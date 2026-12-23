import path from "node:path";
import { FileSystemAdapter, Notice, Plugin, addIcon } from "obsidian";
import { BackupEngine } from "./core/backup-engine";
import { derivePlanId } from "./core/codec";
import { describeError, errorCode, isAbortError, SnapVaultError } from "./core/errors";
import { formatLocalDateTime } from "./core/format";
import { assertDisjointVaultAndTarget, pathIsInsideOrEqual } from "./core/path-utils";
import {
  BackupRepository,
  discoverBackupSets,
  type DiscoveredSet,
} from "./core/repository";
import { materializeReadableBackup } from "./core/readable-backup";
import { restoreSnapshot } from "./core/restore";
import { applyRetention } from "./core/retention";
import {
  chooseDueMode,
  durationToMs,
  nextRetryAt,
  postSaveGraceMs,
  startupCatchupDelayMs,
} from "./core/schedule";
import {
  DEFAULT_SETTINGS,
  normalizeLoadedSettings,
  sameTarget,
  validateBackupPlan,
  validateTargetConfig,
} from "./core/settings";
import type {
  BackupMode,
  BackupPlan,
  BackupProgress,
  BackupRunResult,
  CleanupResult,
  OssCredential,
  RestoreResult,
  TargetConfig,
  SnapVaultSettings,
  UiLanguage,
  VerificationResult,
} from "./core/types";
import { setUiLanguage, tr } from "./i18n";
import { verifySnapshotDeep } from "./core/verification";
import { SecretCredentialStore } from "./platform/credential-store";
import { ensureRuntimeState, LocalStateStore } from "./platform/local-state";
import { ObsidianHttpTransport } from "./platform/obsidian-http";
import { LocalTarget } from "./targets/local-target";
import { OssTarget } from "./targets/oss-target";
import type { StorageTarget } from "./targets/target";
import { BackupProgressOverlay } from "./ui/progress-overlay";
import { SNAPVAULT_ICON_ID, SNAPVAULT_ICON_SVG } from "./ui/logo";
import { SnapVaultSettingTab } from "./ui/settings-tab";

export interface ActiveTask {
  kind: "backup" | "verify" | "restore" | "cleanup";
  planId: string;
  planName: string;
  phase: BackupProgress["phase"];
  mode?: BackupMode;
  processed?: number;
  total?: number;
  currentPath?: string;
  startedAt: number;
  cancelling?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** Prefer the owning window's timer API in Obsidian; Node tests use the global fallback. */
function scheduleWindowTimeout(callback: () => void, delayMs: number): number {
  if (typeof window !== "undefined") return window.setTimeout(callback, delayMs);
  return globalThis.setTimeout(callback, delayMs) as unknown as number;
}

function cancelWindowTimeout(timer: number): void {
  if (typeof window !== "undefined") window.clearTimeout(timer);
  else globalThis.clearTimeout(timer);
}

export default class SnapVaultPlugin extends Plugin {
  settings: SnapVaultSettings = { ...DEFAULT_SETTINGS, plans: [] };
  localState!: import("./core/types").LocalDeviceState;
  stateStore!: LocalStateStore;
  vaultPath = "";
  secrets!: SecretCredentialStore;
  activeTask: ActiveTask | null = null;
  /** Assigned by the settings tab; used only to refresh already-rendered status text. */
  uiChangeCallback: (() => void) | undefined;

  private timer: number | undefined;
  private isUnloading = false;
  private activeAbort: AbortController | undefined;
  private cancelBackupRequested = false;
  private lastUiProgressAt = 0;
  private readonly notifiedFailures = new Map<string, string>();
  /** One-shot per-session full backups scheduled X seconds after Obsidian starts this plugin. */
  private readonly startupFullDue = new Map<string, number>();
  private progressOverlay: BackupProgressOverlay | undefined;

  async onload(): Promise<void> {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) {
    new Notice(tr("SnapVault 仅支持 Obsidian 桌面端。", "SnapVault supports desktop Obsidian only."));
      return;
    }
    this.vaultPath = adapter.getBasePath();
    const rawSettings = await this.loadData();
    this.settings = normalizeLoadedSettings(rawSettings);
    setUiLanguage(this.settings.language);
    this.stateStore = LocalStateStore.forVault(this.vaultPath);
    this.localState = await this.stateStore.load();
    let stateMigrated = false;
    for (const plan of this.settings.plans) {
      const runtime = this.localState.plans[plan.id];
      if (runtime && runtime.scheduleModelVersion !== 2) {
        // v0.5 plans used a different schedule shape. Give the migrated plan one
        // fresh grace/anchor so opening the new version cannot auto-run it at once.
        if (plan.schedule.fullMode === "interval") {
          runtime.scheduleAnchorAt = new Date().toISOString();
        }
        runtime.firstBackupAfter = new Date(Date.now() + postSaveGraceMs(plan)).toISOString();
        runtime.saveGraceVersion = 2;
        runtime.scheduleModelVersion = 2;
        stateMigrated = true;
      }
      if (runtime && runtime.saveGraceVersion !== 2) {
        // One-time upgrade grace: old plans may be overdue from the previous version,
        // but opening the new version must not auto-start a backup before the user
        // has reviewed/saved the plan. Later runs keep normal scheduling because the
        // marker remains after a successful backup clears firstBackupAfter.
        runtime.firstBackupAfter = new Date(Date.now() + postSaveGraceMs(plan)).toISOString();
        runtime.saveGraceVersion = 2;
        stateMigrated = true;
      }
    }
    let interruptedBackup = false;
    for (const runtime of Object.values(this.localState.plans)) {
      if (!runtime.activeBackup) continue;
      runtime.lastIncompleteAt = new Date().toISOString();
      runtime.lastIncompleteMode = runtime.activeBackup.mode;
      runtime.lastIncompleteReason = "interrupted";
      delete runtime.activeBackup;
      interruptedBackup = true;
      stateMigrated = true;
    }
    if (stateMigrated) await this.persistState();
    this.secrets = new SecretCredentialStore(this.app.secretStorage);
    this.progressOverlay = new BackupProgressOverlay(() => this.cancelActiveBackup());
    if (interruptedBackup) {
      new Notice(
        tr(
          "SnapVault：检测到上次备份没有完成，上次备份并不完整。请尽快重新进行一次备份；已有恢复点仍然保留。",
          "SnapVault: The previous backup did not finish and is incomplete. Please run another backup soon; existing recovery points remain intact.",
        ),
        12000,
      );
    }

    // Same upward-arrow-in-shield mark as the community listing artwork. The
    // monochrome SVG follows Obsidian's currentColor/theme conventions.
    addIcon(SNAPVAULT_ICON_ID, SNAPVAULT_ICON_SVG);
    this.addRibbonIcon(SNAPVAULT_ICON_ID, tr("SnapVault：打开设置", "SnapVault: open settings"), () => {
      this.openSnapVaultSettings();
    });
    this.addSettingTab(new SnapVaultSettingTab(this.app, this));
    this.addCommand({
      id: "backup-all-now",
      name: tr("立即备份所有启用的计划", "Back up all enabled plans now"),
      callback: () => {
        void this.commandBackupAll();
      },
    });

    this.app.workspace.onLayoutReady(() => {
      if (!this.isUnloading) {
        this.scheduleStartupFullBackups();
        this.armScheduler(1000);
      }
    });
  }

  onunload(): void {
    this.isUnloading = true;
    if (this.timer !== undefined) cancelWindowTimeout(this.timer);
    this.timer = undefined;
    this.activeAbort?.abort();
    this.progressOverlay?.destroy();
    this.progressOverlay = undefined;
    this.uiChangeCallback = undefined;
  }

  isBusy(): boolean {
    return this.activeTask !== null;
  }

  notifyUi(progress = false): void {
    // The floating top-right progress card is updated on every runner event,
    // independently of whether the settings tab is open or visible.
    this.progressOverlay?.update(this.activeTask);
    if (progress) {
      const now = Date.now();
      if (now - this.lastUiProgressAt < 120) return;
      this.lastUiProgressAt = now;
    }
    try {
      this.uiChangeCallback?.();
    } catch {
      // A closed or stale settings view must never affect a backup.
    }
  }

  private getPlan(planId: string): BackupPlan {
    const plan = this.settings.plans.find((candidate) => candidate.id === planId);
    if (!plan) throw new SnapVaultError("INVALID_PLAN", "找不到这个备份计划，它可能已被删除。");
    return plan;
  }

  private async persistState(): Promise<void> {
    await this.stateStore.save(this.localState);
  }

  private async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  async setLanguage(language: UiLanguage): Promise<void> {
    this.settings.language = language === "en" ? "en" : "zh";
    setUiLanguage(this.settings.language);
    await this.saveSettings();
    this.notifyUi();
  }

  /** Ribbon action: open this plugin's settings tab in Obsidian's settings modal. */
  private openSnapVaultSettings(): void {
    const setting = (this.app as unknown as {
      setting?: { open(): void; openTabById(id: string): void };
    }).setting;
    if (setting && typeof setting.open === "function" && typeof setting.openTabById === "function") {
      setting.open();
      setting.openTabById(this.manifest.id);
      return;
    }
    new Notice(
      tr(
        "无法自动打开设置。请到 Obsidian 设置 → 社区插件 → SnapVault。",
        "Could not open settings automatically. Go to Obsidian Settings → Community plugins → SnapVault.",
      ),
    );
  }

  /** Build a target for an already validated config. Credentials are required for OSS. */
  buildTarget(configInput: TargetConfig, credential?: OssCredential | null): StorageTarget {
    const config = validateTargetConfig(configInput);
    if (config.kind === "local") {
      assertDisjointVaultAndTarget(this.vaultPath, config.path);
      return new LocalTarget(config.path);
    }
    if (!credential) {
      throw new SnapVaultError("CREDENTIALS_MISSING", "尚未保存这个计划的 OSS AccessKey 凭据。");
    }
    return new OssTarget(config, credential, new ObsidianHttpTransport());
  }

  createTargetForPlan(plan: BackupPlan): StorageTarget {
    return this.buildTarget(plan.target, plan.target.kind === "oss" ? this.secrets.getOssCredential(plan.id) : undefined);
  }

  getOssCredential(planId: string): OssCredential | null {
    return this.secrets.getOssCredential(planId);
  }

  hasOssCredential(planId: string): boolean {
    return this.secrets.getOssCredential(planId) !== null;
  }

  createRepository(plan: BackupPlan, backupSetId?: string): BackupRepository {
    const target = this.createTargetForPlan(plan);
    if (backupSetId) return new BackupRepository(target, backupSetId);
    return new BackupRepository(target, ensureRuntimeState(this.localState, plan.id).backupSetId);
  }

  /** Create for a plan with a new (possibly unsaved) config and optional fresh credential. */
  buildTargetForConfig(configInput: TargetConfig, credential?: OssCredential | null): StorageTarget {
    return this.buildTarget(configInput, credential);
  }

  async savePlan(planInput: BackupPlan, newOssCredential?: OssCredential): Promise<BackupPlan> {
    const plan = validateBackupPlan(planInput);
    const existingIndex = this.settings.plans.findIndex((candidate) => candidate.id === plan.id);
    const existing = existingIndex >= 0 ? this.settings.plans[existingIndex] : undefined;
    plan.updatedAt = new Date().toISOString();
    if (existing) plan.createdAt = existing.createdAt;

    if (plan.target.kind === "oss") {
      if (newOssCredential) {
        this.secrets.setOssCredential(plan.id, newOssCredential);
      } else if (!existing || existing.target.kind !== "oss") {
        throw new SnapVaultError("CREDENTIALS_MISSING", "添加 OSS 目标时请填写 AccessKey ID 和 AccessKey Secret。");
      } else if (!this.secrets.getOssCredential(plan.id)) {
        throw new SnapVaultError("CREDENTIALS_MISSING", "这个计划还没有保存 OSS 凭据，请重新填写。");
      }
    } else if (existing?.target.kind === "oss") {
      this.secrets.clearOssCredential(plan.id);
    }

    const targetChanged = existing ? !sameTarget(existing.target, plan.target) : false;
    const scheduleChanged = !existing || JSON.stringify(existing.schedule) !== JSON.stringify(plan.schedule);
    if (targetChanged) {
      // A different destination is a different backup lineage. Old remote backups stay
      // untouched and can still be found by the restore scanner.
      delete this.localState.plans[plan.id];
    }
    const runtime = ensureRuntimeState(this.localState, plan.id);
    // Saving/editing a plan never immediately launches a backup. Its next automatic
    // run is postponed until at least one interval from now; manual backup is separate.
    const saveNow = Date.now();
    runtime.firstBackupAfter = new Date(saveNow + postSaveGraceMs(plan)).toISOString();
    runtime.saveGraceVersion = 2;
    runtime.scheduleModelVersion = 2;
    if (plan.schedule.fullMode === "interval" && (scheduleChanged || !runtime.scheduleAnchorAt)) {
      // "以第一次启动/启用为准": the fixed grid is anchored when this schedule starts.
      runtime.scheduleAnchorAt = new Date(saveNow).toISOString();
    }
    this.startupFullDue.delete(plan.id);
    if (existingIndex >= 0) this.settings.plans[existingIndex] = plan;
    else this.settings.plans.push(plan);
    await this.saveSettings();
    await this.persistState();
    this.pokeScheduler();
    this.notifyUi();
    return plan;
  }

  async deletePlan(planId: string): Promise<void> {
    if (this.activeTask?.planId === planId) {
      throw new SnapVaultError("ALREADY_RUNNING", "这个计划正在执行任务，请等待完成后再删除。");
    }
    const plan = this.settings.plans.find((candidate) => candidate.id === planId);
    if (!plan) return;
    this.settings.plans = this.settings.plans.filter((candidate) => candidate.id !== planId);
    delete this.localState.plans[planId];
    this.notifiedFailures.delete(planId);
    if (plan.target.kind === "oss") this.secrets.clearOssCredential(planId);
    await this.saveSettings();
    await this.persistState();
    this.pokeScheduler();
    this.notifyUi();
  }

  async setPlanEnabled(planId: string, enabled: boolean): Promise<void> {
    const plan = this.getPlan(planId);
    if (enabled && plan.target.kind === "oss" && !this.secrets.getOssCredential(plan.id)) {
      throw new SnapVaultError(
        "CREDENTIALS_MISSING",
        "这个 OSS 计划还没有保存凭据。请先点击“编辑”填写 AccessKey ID 与 AccessKey Secret，再启用。",
      );
    }
    plan.enabled = enabled;
    plan.updatedAt = new Date().toISOString();
    await this.saveSettings();
    this.pokeScheduler();
    this.notifyUi();
  }

  /**
   * Import only the plan configurations selected in the preview. Every plan
   * starts paused with a fresh id. OSS credentials are stored only when the
   * user opted in to export them, selected that plan, and confirmed import.
   */
  async importPlanConfigurations(
    selectedPlans: BackupPlan[],
    credentialsByPlanId: Record<string, OssCredential> = {},
  ): Promise<BackupPlan[]> {
    if (selectedPlans.length === 0) {
      throw new SnapVaultError("INVALID_PLAN", "请至少选择一个要导入的备份计划。");
    }
    const usedIds = new Set(this.settings.plans.map((plan) => plan.id));
    const now = new Date().toISOString();
    const imported: BackupPlan[] = [];
    const credentialCopies: Array<{ planId: string; credential: OssCredential }> = [];
    for (const input of selectedPlans) {
      const checked = validateBackupPlan({ ...input, enabled: false, updatedAt: now });
      let id = checked.id;
      while (usedIds.has(id)) id = derivePlanId();
      const plan = validateBackupPlan({ ...checked, id });
      usedIds.add(plan.id);
      const credential = plan.target.kind === "oss" ? credentialsByPlanId[checked.id] : undefined;
      if (credential) credentialCopies.push({ planId: plan.id, credential });
      imported.push(plan);
    }
    for (const item of credentialCopies) this.secrets.setOssCredential(item.planId, item.credential);
    this.settings.plans.push(...imported);
    await this.saveSettings();
    this.pokeScheduler();
    this.notifyUi();
    return imported;
  }

  private stateRuntime(planId: string): import("./core/types").PlanRuntimeState {
    return ensureRuntimeState(this.localState, planId);
  }

  private setActiveProgress(progress: BackupProgress): void {
    if (!this.activeTask) return;
    this.activeTask.phase = progress.phase;
    this.activeTask.processed = progress.processed;
    this.activeTask.total = progress.total;
    this.activeTask.currentPath = progress.currentPath;
    this.notifyUi(true);
  }

  /** User-initiated stop. Only pre-commit backup work can be cancelled/rolled back. */
  cancelActiveBackup(): boolean {
    const task = this.activeTask;
    if (!task || task.kind !== "backup" || task.cancelling) return false;
    if (!["preparing", "scanning", "uploading"].includes(task.phase)) return false;
    task.cancelling = true;
    this.cancelBackupRequested = true;
    this.activeAbort?.abort();
    new Notice(tr("SnapVault：正在终止本次备份并回滚本次产生的数据…", "SnapVault: Stopping this backup and rolling back data created by this run…"), 5000);
    this.notifyUi(true);
    return true;
  }

  /** Delete only objects uploaded by this attempt that no committed or trashed manifest references. */
  private async rollbackUncommittedUploads(repository: BackupRepository, uploaded: Set<string>): Promise<number> {
    if (uploaded.size === 0) return 0;
    const referenced = new Set<string>();
    for (const snapshot of await repository.getAllSnapshots()) {
      for (const file of snapshot.files) referenced.add(file.hash);
    }
    for (const entry of await repository.listTrashSnapshots()) {
      for (const file of entry.manifest.files) referenced.add(file.hash);
    }
    let deleted = 0;
    for (const hash of uploaded) {
      if (referenced.has(hash)) continue;
      await repository.target.delete(repository.objectKey(hash));
      await repository.deleteGcMarker(hash).catch(() => undefined);
      deleted += 1;
    }
    return deleted;
  }

  private explainFailure(error: unknown): string {
    const message = describeError(error);
    const code = errorCode(error);
    if (code === "CREDENTIALS_MISSING" || code === "OSS_AUTH" || code === "OSS_SIGNATURE" || code === "OSS_FORBIDDEN") {
      return `${message} 请到 SnapVault 设置中检查目标权限和 OSS 凭据。`;
    }
    return message;
  }

  private notifyFailure(plan: PlanRuntimeStateView, error: unknown, trigger: "manual" | "schedule"): void {
    const signature = `${errorCode(error) ?? ""}:${describeError(error)}`;
    if (trigger === "schedule" && this.notifiedFailures.get(plan.id) === signature) return;
    this.notifiedFailures.set(plan.id, signature);
    const lastGood = plan.lastSuccessAt
      ? tr(`上次成功的恢复点仍然保留（${formatLocalDateTime(new Date(plan.lastSuccessAt))}）。`, `The last successful recovery point is still available (${formatLocalDateTime(new Date(plan.lastSuccessAt))}).`)
      : tr("目前还没有成功创建的恢复点。", "No recovery point has been created successfully yet.");
    new Notice(
      tr(`SnapVault：“${plan.planName}”备份未完成。${this.explainFailure(error)} ${lastGood}`, `SnapVault: Backup of “${plan.planName}” did not complete. ${this.explainFailure(error)} ${lastGood}`),
      10000,
    );
  }

  /**
   * Run a backup. Operational failures are reported in the UI and recorded in
   * state; this method returns null instead of throwing, so the scheduler can
   * continue with other plans safely.
   */
  async executeBackup(
    plan: BackupPlan,
    requestedMode: BackupMode,
    trigger: "manual" | "schedule",
  ): Promise<BackupRunResult | null> {
    if (this.activeTask) {
    if (trigger === "manual") new Notice(tr("SnapVault：已有任务正在运行，请稍后再试。", "SnapVault: Another task is already running. Please try again later."));
      return null;
    }
    const runtime = this.stateRuntime(plan.id);
    const firstSuccess = !runtime.lastSuccessAt;
    const startedAt = Date.now();
    const abort = new AbortController();
    this.activeAbort = abort;
    this.cancelBackupRequested = false;
    const uploadedThisRun = new Set<string>();
    this.activeTask = {
      kind: "backup",
      planId: plan.id,
      planName: plan.name,
      mode: requestedMode,
      phase: "preparing",
      startedAt,
    };
    this.notifyUi();
    let result: BackupRunResult | null = null;
    try {
      runtime.lastAttemptAt = new Date(startedAt).toISOString();
      runtime.lastAttemptMode = requestedMode;
      runtime.activeBackup = { mode: requestedMode, startedAt: runtime.lastAttemptAt, trigger };
      await this.persistState();
      const target = this.createTargetForPlan(plan);
      const engine = new BackupEngine({
        target,
        backupSetId: runtime.backupSetId,
        vaultRoot: this.vaultPath,
        profile: plan.profile,
        deviceId: this.localState.deviceId,
        deviceName: this.localState.deviceName,
        signal: abort.signal,
        onObjectUploaded: (hash) => uploadedThisRun.add(hash),
        onProgress: (progress) => this.setActiveProgress(progress),
      });
      result = await engine.run(requestedMode);
      const manifest = result.manifest;
      runtime.lastSuccessAt = manifest.createdAt;
      runtime.lastSuccessMode = manifest.mode;
      runtime.lastSnapshotId = manifest.id;
      delete runtime.firstBackupAfter;
      if (manifest.mode === "full") runtime.lastFullSuccessAt = manifest.createdAt;
      runtime.lastDurationMs = Date.now() - startedAt;
      runtime.lastUploadedObjects = result.runStats.uploadedObjects;
      runtime.lastUploadedBytes = result.runStats.uploadedBytes;
      runtime.consecutiveFailures = 0;
      delete runtime.activeBackup;
      delete runtime.lastIncompleteAt;
      delete runtime.lastIncompleteMode;
      delete runtime.lastIncompleteReason;
      delete runtime.lastIncompleteRolledBackObjects;
      delete runtime.lastError;
      delete runtime.lastErrorCode;
      delete runtime.nextRetryAt;
      this.notifiedFailures.delete(plan.id);
      // Persist the committed recovery point immediately, before convenience
      // publishing/cleanup. A later crash must not report this run as incomplete.
      await this.persistState();

      const repository = new BackupRepository(target, runtime.backupSetId);
      if (plan.readableBackups === "off") {
        runtime.lastReadableFiles = 0;
        delete runtime.lastReadableFolder;
        delete runtime.lastReadableEmpty;
        delete runtime.lastReadableError;
      } else {
        this.activeTask.phase = "publishing";
        this.activeTask.processed = undefined;
        this.activeTask.total = undefined;
        this.activeTask.currentPath = undefined;
        this.notifyUi();
        try {
          result.readableBackups = await materializeReadableBackup(repository, manifest, plan.readableBackups, {
            signal: abort.signal,
            onProgress: (progress) => this.setActiveProgress(progress),
          });
          runtime.lastReadableAt = result.readableBackups.createdAt;
          if (result.readableBackups.folderCreated) {
            runtime.lastReadableFolder = result.readableBackups.folderName;
            runtime.lastReadableFiles = result.readableBackups.files;
            delete runtime.lastReadableEmpty;
          } else {
            // A delta-mode incremental with no added/modified files creates no
            // empty placeholder object in the visible target namespace.
            delete runtime.lastReadableFolder;
            runtime.lastReadableFiles = 0;
            runtime.lastReadableEmpty = true;
          }
          delete runtime.lastReadableError;
        } catch (readableError) {
          // The checksummed recovery point is already committed. A convenience
          // folder failure is reported separately and never rolls it back.
          runtime.lastReadableError = isAbortError(readableError) || abort.signal.aborted
            ? "快照已提交，但可读备份文件夹生成被中断。"
            : this.explainFailure(readableError);
          result.readableBackupsError = runtime.lastReadableError;
        }
      }

      this.activeTask.phase = "cleaning";
      this.notifyUi();
      try {
        result.cleanup = await applyRetention(
          repository,
          new Date(),
          plan.retention,
        );
        runtime.lastCleanupAt = new Date().toISOString();
        runtime.lastCleanupPendingTrash = result.cleanup.pendingTrashSnapshots;
        runtime.lastCleanupPendingGc = result.cleanup.pendingGcHashes.length;
        runtime.lastCleanupPendingGcBytes = result.cleanup.pendingGcBytes;
        delete runtime.lastCleanupError;
      } catch (cleanupError) {
        runtime.lastCleanupError = this.explainFailure(cleanupError);
        result.cleanupError = runtime.lastCleanupError;
      }
      await this.persistState();

      const modeLabel = manifest.mode === "full" ? "全量" : "增量";
      if (trigger === "manual") {
        const uploaded = result.runStats.uploadedObjects
          ? tr(`上传 ${result.runStats.uploadedObjects} 个对象（${formatBytes(result.runStats.uploadedBytes)}）`, `uploaded ${result.runStats.uploadedObjects} objects (${formatBytes(result.runStats.uploadedBytes)})`)
          : tr("没有新增对象需要上传", "no new objects needed uploading");
        const cleaned = result.cleanup?.removedSnapshotIds.length
          ? tr(`；清理了 ${result.cleanup.removedSnapshotIds.length} 个过期恢复点`, `; cleaned ${result.cleanup.removedSnapshotIds.length} expired recovery points`)
          : "";
        const readable = result.readableBackups
          ? tr(`；已生成可读备份文件夹“${result.readableBackups.folderName}”（${result.readableBackups.files} 个文件）`, `; generated readable folder “${result.readableBackups.folderName}” (${result.readableBackups.files} files)`)
          : "";
        new Notice(
          tr(
            `SnapVault：“${plan.name}”${modeLabel}备份完成，共 ${manifest.files.length} 个文件；${uploaded}${cleaned}${readable}。`,
            `SnapVault: “${plan.name}” ${manifest.mode === "full" ? "full" : "incremental"} backup completed with ${manifest.files.length} files; ${uploaded}${cleaned}${readable}.`,
          ),
          7000,
        );
      } else if (firstSuccess) {
        new Notice(tr(`SnapVault：已为“${plan.name}”创建首个恢复点，共 ${manifest.files.length} 个文件。`, `SnapVault: Created the first recovery point for “${plan.name}” with ${manifest.files.length} files.`), 7000);
      }
      if (result.cleanupError) {
        new Notice(tr(`SnapVault：备份已完成，但清理旧恢复点失败：${result.cleanupError}`, `SnapVault: Backup completed, but cleanup of old recovery points failed: ${result.cleanupError}`), 10000);
      }
      if (result.readableBackupsError) {
        if (!this.isUnloading) {
          new Notice(tr(`SnapVault：恢复点已提交，但可读备份文件夹生成失败：${result.readableBackupsError}`, `SnapVault: The recovery point was committed, but generating the readable backup folder failed: ${result.readableBackupsError}`), 10000);
        }
      }
      this.activeTask.phase = "done";
      this.activeTask.processed = 1;
      this.activeTask.total = 1;
      this.activeTask.currentPath = undefined;
      this.notifyUi(true);
    } catch (error) {
      if (result) {
        // The manifest was already committed. A local-state write failure must not
        // turn a successful recovery point into a reported backup failure.
        if (!this.isUnloading) {
          new Notice(tr("SnapVault：新恢复点已经提交到目标，但无法保存本机运行状态。请到设置中运行“验证恢复点”确认。", "SnapVault: The new recovery point was committed at the target, but local runtime state could not be saved. Use Verify recovery point in settings to confirm."), 10000);
        }
      } else if (isAbortError(error) || abort.signal.aborted || this.isUnloading || this.cancelBackupRequested) {
        let rolledBack = 0;
        try {
          rolledBack = await this.rollbackUncommittedUploads(new BackupRepository(this.createTargetForPlan(plan), runtime.backupSetId), uploadedThisRun);
        } catch {
          // The incomplete marker is still persisted; leftover unreferenced
          // objects are safe and can be collected by normal GC later.
        }
        const userCancelled = this.cancelBackupRequested && !this.isUnloading;
        runtime.lastIncompleteAt = new Date().toISOString();
        runtime.lastIncompleteMode = requestedMode;
        runtime.lastIncompleteReason = userCancelled ? "user-cancelled" : "interrupted";
        runtime.lastIncompleteRolledBackObjects = rolledBack;
        delete runtime.activeBackup;
        runtime.lastError = userCancelled
          ? `本次备份已终止并回滚 ${rolledBack} 个本次新增的未引用对象；本次备份并不完整。`
          : "上次备份没有完成，本次备份并不完整。请尽快重新备份。";
        runtime.lastErrorCode = "ABORTED";
        await this.persistState().catch(() => undefined);
        if (userCancelled && !this.isUnloading) {
          new Notice(tr("SnapVault：本次备份已终止并回滚本次新增的数据；本次备份并不完整，请尽快重新备份。", "SnapVault: This backup was stopped and its newly created data was rolled back. The backup is incomplete—run another backup soon."), 10000);
        }
      } else {
        runtime.lastIncompleteAt = new Date().toISOString();
        runtime.lastIncompleteMode = requestedMode;
        runtime.lastIncompleteReason = "failed";
        delete runtime.activeBackup;
        runtime.lastError = this.explainFailure(error);
        runtime.lastErrorCode = errorCode(error) ?? "UNKNOWN";
        runtime.consecutiveFailures = (runtime.consecutiveFailures ?? 0) + 1;
        runtime.nextRetryAt = nextRetryAt(new Date(), runtime.consecutiveFailures);
        runtime.lastDurationMs = Date.now() - startedAt;
        await this.persistState().catch(() => undefined);
        if (!this.isUnloading) {
          this.notifyFailure(
            { id: plan.id, planName: plan.name, lastSuccessAt: runtime.lastSuccessAt },
            error,
            trigger,
          );
        }
      }
    } finally {
      this.cancelBackupRequested = false;
      this.activeTask = null;
      this.activeAbort = undefined;
      this.notifyUi();
    }
    return result;
  }

  async runBackupNow(planId: string, requestedMode: BackupMode): Promise<BackupRunResult | null> {
    let plan: BackupPlan;
    try {
      plan = this.getPlan(planId);
    } catch (error) {
      new Notice(`SnapVault：${describeError(error)}`);
      return null;
    }
    if (this.activeTask) {
      new Notice(tr("SnapVault：已有任务正在运行，请稍后再试。", "SnapVault: Another task is already running. Please try again later."));
      return null;
    }
    return this.executeBackup(plan, requestedMode, "manual");
  }

  private async commandBackupAll(): Promise<void> {
    if (this.activeTask) {
      new Notice(tr("SnapVault：已有任务正在运行，请稍后再试。", "SnapVault: Another task is already running. Please try again later."));
      return;
    }
    const enabled = this.settings.plans.filter((plan) => plan.enabled);
    if (enabled.length === 0) {
      new Notice(tr("SnapVault：没有启用的备份计划。", "SnapVault: There are no enabled backup plans."));
      return;
    }
    for (const plan of enabled) {
      if (this.isUnloading) break;
      const mode = plan.schedule.strategy === "full-only" ? "full" : "incremental";
      await this.executeBackup(plan, mode, "manual");
    }
  }

  async verifyLatest(planId: string): Promise<VerificationResult | null> {
    let plan: BackupPlan;
    try {
      plan = this.getPlan(planId);
    } catch (error) {
      new Notice(`SnapVault：${describeError(error)}`);
      return null;
    }
    if (this.activeTask) {
      new Notice(tr("SnapVault：已有任务正在运行，请稍后再试。", "SnapVault: Another task is already running. Please try again later."));
      return null;
    }
    const runtime = this.stateRuntime(planId);
    const abort = new AbortController();
    this.activeAbort = abort;
    this.activeTask = { kind: "verify", planId, planName: plan.name, phase: "verifying", startedAt: Date.now() };
    this.notifyUi();
    try {
      const repo = new BackupRepository(this.createTargetForPlan(plan), runtime.backupSetId);
      const manifest = await repo.getLatestSnapshot();
      if (!manifest) throw new SnapVaultError("TARGET_NOT_FOUND", "还没有可验证的恢复点，请先完成一次备份。");
      const result = await verifySnapshotDeep(repo, manifest, {
        signal: abort.signal,
        onProgress: (progress) => this.setActiveProgress(progress),
      });
      runtime.lastVerifiedAt = new Date().toISOString();
      runtime.lastVerifyOk = result.ok;
      runtime.lastVerifiedSnapshotId = manifest.id;
      runtime.lastVerifySummary = result.ok
        ? `对象 ${result.checkedObjects} 个全部通过`
        : `缺失 ${result.missingObjects.length} 个，损坏 ${result.corruptObjects.length} 个，错误 ${result.errors.length} 条`;
      await this.persistState();
      if (result.ok) {
        new Notice(tr(`SnapVault：恢复点验证通过（${result.checkedObjects} 个对象全部读回校验）。`, `SnapVault: Recovery point verification passed (${result.checkedObjects} objects read back and verified).`), 6000);
      } else {
        new Notice(tr(`SnapVault：恢复点验证未通过：${runtime.lastVerifySummary}。请保留旧备份并运行一次全量备份。`, `SnapVault: Recovery point verification failed: ${runtime.lastVerifySummary}. Keep the old backups and run a full backup.`), 10000);
      }
      return result;
    } catch (error) {
      runtime.lastVerifiedAt = new Date().toISOString();
      runtime.lastVerifyOk = false;
      runtime.lastVerifiedSnapshotId = runtime.lastSnapshotId;
      runtime.lastVerifySummary = describeError(error);
      await this.persistState().catch(() => undefined);
      new Notice(tr(`SnapVault：验证没有完成：${describeError(error)}`, `SnapVault: Verification did not complete: ${describeError(error)}`), 10000);
      return null;
    } finally {
      this.activeTask = null;
      this.activeAbort = undefined;
      this.notifyUi();
    }
  }

  /**
   * Explicit user-requested deep cleanup: retention selection still protects
   * retained snapshots and shared objects, but both safety grace periods are
   * skipped after the confirmation dialog. Never triggered by a schedule.
   */
  async purgeExpiredNow(planId: string): Promise<CleanupResult | null> {
    let plan: BackupPlan;
    try {
      plan = this.getPlan(planId);
    } catch (error) {
      new Notice(`SnapVault：${describeError(error)}`);
      return null;
    }
    if (this.activeTask) {
      new Notice(tr("SnapVault：已有任务正在运行，请稍后再试。", "SnapVault: Another task is already running. Please try again later."));
      return null;
    }
    const runtime = this.stateRuntime(planId);
    this.activeTask = { kind: "cleanup", planId, planName: plan.name, phase: "cleaning", startedAt: Date.now() };
    this.notifyUi();
    try {
      const repository = new BackupRepository(this.createTargetForPlan(plan), runtime.backupSetId);
      const result = await applyRetention(repository, new Date(), plan.retention, { purgeAll: true });
      runtime.lastCleanupAt = new Date().toISOString();
      runtime.lastCleanupPendingTrash = result.pendingTrashSnapshots;
      runtime.lastCleanupPendingGc = result.pendingGcHashes.length;
      runtime.lastCleanupPendingGcBytes = result.pendingGcBytes;
      delete runtime.lastCleanupError;
      await this.persistState();
      new Notice(
        tr(
          `SnapVault：已清理 ${result.removedSnapshotIds.length} 个已过期备份，释放 ${formatBytes(result.freedBytes)}；${result.retainedSnapshotIds.length} 个受保护恢复点及其共享对象未被删除。`,
          `SnapVault: Cleaned ${result.removedSnapshotIds.length} expired ${result.removedSnapshotIds.length === 1 ? "backup" : "backups"}, freeing ${formatBytes(result.freedBytes)}; ${result.retainedSnapshotIds.length} protected recovery points and their shared objects were kept.`,
        ),
        7000,
      );
      return result;
    } catch (error) {
      const message = this.explainFailure(error);
      runtime.lastCleanupError = message;
      await this.persistState().catch(() => undefined);
      new Notice(tr(`SnapVault：清理已过期备份没有完成：${message}`, `SnapVault: Cleaning expired backups did not complete: ${message}`), 10000);
      return null;
    } finally {
      this.activeTask = null;
      this.notifyUi();
    }
  }

  async discoverSets(plan: BackupPlan): Promise<DiscoveredSet[]> {
    const target = this.createTargetForPlan(plan);
    const result = await discoverBackupSets(target);
    if (result.unreadable.length > 0) {
      new Notice(tr(`SnapVault：有 ${result.unreadable.length} 个备份集无法读取，已跳过。`, `SnapVault: ${result.unreadable.length} backup sets could not be read and were skipped.`), 8000);
    }
    return result.sets;
  }

  async restoreFromPlan(options: {
    plan: BackupPlan;
    backupSetId: string;
    snapshotId: string;
    destinationDir: string;
    selectedPaths?: string[];
  }): Promise<RestoreResult> {
    if (this.activeTask) throw new SnapVaultError("ALREADY_RUNNING", "已有任务正在运行，请等待完成后再恢复。");
    const destination = path.resolve(options.destinationDir);
    if (pathIsInsideOrEqual(this.vaultPath, destination)) {
      throw new SnapVaultError(
        "BAD_DESTINATION",
        "为避免影响正在使用的知识库，SnapVault 只恢复到当前知识库之外的新文件夹。",
      );
    }
    const abort = new AbortController();
    this.activeAbort = abort;
    this.activeTask = {
      kind: "restore",
      planId: options.plan.id,
      planName: options.plan.name,
      phase: "restoring",
      startedAt: Date.now(),
    };
    this.notifyUi();
    try {
      const repo = new BackupRepository(this.createTargetForPlan(options.plan), options.backupSetId);
      const manifest = await repo.getSnapshot(options.snapshotId);
      return await restoreSnapshot(repo, manifest, {
        destinationDir: destination,
        ...(options.selectedPaths ? { selectedPaths: options.selectedPaths } : {}),
        signal: abort.signal,
        onProgress: (progress) => this.setActiveProgress(progress),
      });
    } finally {
      this.activeTask = null;
      this.activeAbort = undefined;
      this.notifyUi();
    }
  }

  private pokeScheduler(): void {
    if (!this.isUnloading) this.armScheduler(350);
  }

  private armScheduler(delayMs: number): void {
    if (this.isUnloading) return;
    if (this.timer !== undefined) cancelWindowTimeout(this.timer);
    this.timer = scheduleWindowTimeout(() => {
      this.timer = undefined;
      void this.schedulerTick();
    }, delayMs);
  }

  private async schedulerTick(): Promise<void> {
    try {
      await this.runScheduledPass();
    } catch (error) {
      console.error("SnapVault scheduler error", error);
    } finally {
      if (!this.isUnloading) this.armScheduler(this.schedulerDelayMs());
    }
  }

  private scheduleStartupFullBackups(): void {
    this.startupFullDue.clear();
    const now = Date.now();
    for (const plan of this.settings.plans) {
      const delay = startupCatchupDelayMs(plan);
      if (delay === undefined) continue;
      const runtime = this.localState.plans[plan.id];
      const intervalMs = durationToMs(plan.schedule.fullEvery);
      const lastFull = runtime?.lastFullSuccessAt ? Date.parse(runtime.lastFullSuccessAt) : Number.NaN;
      // Startup-catchup: only if the full interval has elapsed (or no full yet).
      if (Number.isFinite(lastFull) && now - lastFull < intervalMs) continue;
      let dueAt = now + delay;
      const grace = runtime?.firstBackupAfter ? Date.parse(runtime.firstBackupAfter) : Number.NaN;
      if (Number.isFinite(grace)) dueAt = Math.max(dueAt, grace);
      this.startupFullDue.set(plan.id, dueAt);
    }
  }

  private schedulerDelayMs(): number {
    if (this.activeTask) return 1500;
    let delay = 15_000;
    const now = Date.now();
    for (const [planId, dueAt] of this.startupFullDue) {
      const plan = this.settings.plans.find((candidate) => candidate.id === planId);
      if (!plan?.enabled) continue;
      delay = Math.min(delay, Math.max(50, dueAt - now));
    }
    return delay;
  }

  private async runScheduledPass(): Promise<void> {
    if (this.isUnloading || this.activeTask) return;
    for (const plan of [...this.settings.plans]) {
      if (this.isUnloading || this.activeTask) break;
      const runtime = this.localState.plans[plan.id];
      const now = new Date();
      const startupDueAt = this.startupFullDue.get(plan.id);
      let mode: BackupMode | null = null;
      if (startupDueAt !== undefined) {
        if (!plan.enabled) {
          this.startupFullDue.delete(plan.id);
          continue;
        }
        if (now.getTime() < startupDueAt) {
          // A due hybrid incremental must not jump ahead of the pending full.
          continue;
        }
        // The startup full is one-shot for this app/plugin session.
        this.startupFullDue.delete(plan.id);
        mode = "full";
      }
      if (!mode) mode = chooseDueMode(plan, runtime, now);
      if (mode) await this.executeBackup(plan, mode, "schedule");
    }
  }
}

interface PlanRuntimeStateView {
  id: string;
  planName: string;
  lastSuccessAt?: string;
}
