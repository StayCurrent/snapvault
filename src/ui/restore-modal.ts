import path from "node:path";
import { App, Modal, Notice } from "obsidian";
import { describeError } from "../core/errors";
import { formatDateTimeCompact, makeBackupFolderName, profileLabel, snapshotIdMode, snapshotIdTime } from "../core/format";
import type { BackupRepository, DiscoveredSet } from "../core/repository";
import type { SnapshotManifest } from "../core/types";
import type SnapVaultPlugin from "../main";
import { getUiLanguage, localizeDom, localizeText, tr } from "../i18n";
import { activeDescription, formatBytes, formatDateTime, targetLabel } from "./format";

export class RestoreModal extends Modal {
  private sets: DiscoveredSet[] = [];
  private repo: BackupRepository | undefined;
  private manifest: SnapshotManifest | undefined;
  private seriesSelect!: HTMLSelectElement;
  private snapshotSelect!: HTMLSelectElement;
  private detailsEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private destinationInput!: HTMLInputElement;
  private pathsInput!: HTMLTextAreaElement;
  private restoreButton!: HTMLButtonElement;
  private rescanButton!: HTMLButtonElement;
  private pollId: number | undefined;

  constructor(
    app: App,
    private readonly plugin: SnapVaultPlugin,
    private readonly plan: import("../core/types").BackupPlan,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("snapvault-restore-modal");
    this.titleEl.setText("从备份恢复");
    const { contentEl } = this;
    contentEl.createEl("p", {
      cls: "snapvault-modal-intro",
      text: "恢复会先下载并校验到临时目录，全部通过后才写入新位置。当前知识库不会被修改。",
    });
    contentEl.createEl("p", { cls: "snapvault-target-line", text: tr(`来源目标：${targetLabel(this.plan.target)}`, `Source target: ${targetLabel(this.plan.target)}`) });

    const topButtons = contentEl.createDiv({ cls: "snapvault-modal-buttons snapvault-align-left" });
    this.rescanButton = topButtons.createEl("button", { text: "重新扫描备份集", cls: "snapvault-btn is-secondary" });
    this.rescanButton.addEventListener("click", () => void this.scan());

    const fields = contentEl.createDiv({ cls: "snapvault-restore-fields" });
    const seriesLabel = fields.createEl("label", { text: "选择备份系列（按设备分别保存）" });
    seriesLabel.htmlFor = "snapvault-restore-series";
    this.seriesSelect = fields.createEl("select", { attr: { id: "snapvault-restore-series" } });
    this.seriesSelect.disabled = true;
    this.seriesSelect.addEventListener("change", () => void this.loadSnapshots());

    const snapshotLabel = fields.createEl("label", { text: "选择恢复时间点" });
    snapshotLabel.htmlFor = "snapvault-restore-snapshot";
    this.snapshotSelect = fields.createEl("select", { attr: { id: "snapvault-restore-snapshot" } });
    this.snapshotSelect.disabled = true;
    this.snapshotSelect.addEventListener("change", () => void this.loadDetails());

    this.detailsEl = fields.createDiv({ cls: "snapvault-snapshot-details" });

    const destinationLabel = fields.createEl("label", { text: "恢复到新文件夹（必须在当前知识库之外）" });
    destinationLabel.htmlFor = "snapvault-restore-destination";
    this.destinationInput = fields.createEl("input", {
      type: "text",
      attr: { id: "snapvault-restore-destination", spellcheck: "false" },
      cls: "snapvault-wide-input",
    });
    const suffix = formatDateTimeCompact(new Date());
    this.destinationInput.value = path.join(
      path.dirname(this.plugin.vaultPath),
      `${path.basename(this.plugin.vaultPath)}-restored-${suffix}`,
    );

    const pathsLabel = fields.createEl("label", { text: "只恢复部分文件或文件夹（可选）" });
    pathsLabel.htmlFor = "snapvault-restore-paths";
    this.pathsInput = fields.createEl("textarea", {
      attr: {
        id: "snapvault-restore-paths",
        placeholder: "每行一个知识库相对路径，例如：folder/某篇笔记.md\n留空表示恢复整个快照",
        rows: "3",
        spellcheck: "false",
      },
      cls: "snapvault-wide-textarea",
    });

    this.statusEl = contentEl.createDiv({ cls: "snapvault-modal-status" });
    const buttons = contentEl.createDiv({ cls: "snapvault-modal-buttons" });
    const cancel = buttons.createEl("button", { text: "关闭", cls: "snapvault-btn is-ghost" });
    cancel.addEventListener("click", () => this.close());
    this.restoreButton = buttons.createEl("button", { text: "开始恢复", cls: "snapvault-btn is-primary" });
    this.restoreButton.disabled = true;
    this.restoreButton.addEventListener("click", () => void this.restore());

    this.pollId = window.setInterval(() => {
      const active = this.plugin.activeTask;
      if (active?.kind === "restore" && active.planId === this.plan.id) {
        this.statusEl.setText(activeDescription(active));
        this.statusEl.removeClass("is-ok", "is-error", "is-info");
        this.statusEl.addClass("is-info");
      }
    }, 150);
    localizeDom(this.contentEl);
    localizeDom(this.titleEl);
    void this.scan();
  }

  private setStatus(text: string, tone: "info" | "ok" | "error"): void {
    if (!this.statusEl) return;
    this.statusEl.setText(localizeText(text));
    this.statusEl.removeClass("is-ok", "is-error", "is-info");
    this.statusEl.addClass(tone === "ok" ? "is-ok" : tone === "error" ? "is-error" : "is-info");
  }

  private setScanning(busy: boolean): void {
    this.rescanButton.disabled = busy;
    this.seriesSelect.disabled = busy || this.sets.length === 0;
  }

  private async scan(): Promise<void> {
    this.setScanning(true);
    this.setStatus("正在扫描目标中的 SnapVault 备份集…", "info");
    this.restoreButton.disabled = true;
    this.snapshotSelect.disabled = true;
    this.snapshotSelect.empty();
    this.detailsEl.empty();
    this.repo = undefined;
    this.manifest = undefined;
    try {
      this.sets = (await this.plugin.discoverSets(this.plan)).filter((set) => set.snapshotIds.length > 0);
      this.sets.sort((a, b) => {
        const left = a.snapshotIds[0] ?? "";
        const right = b.snapshotIds[0] ?? "";
        return left < right ? 1 : left > right ? -1 : 0;
      });
      this.seriesSelect.empty();
      if (this.sets.length === 0) {
        this.setStatus("这个目标里没有发现可恢复的 SnapVault 备份集。请确认目标与凭据正确，且之前已经成功完成过备份。", "error");
        return;
      }
      for (const set of this.sets) {
        const latest = set.snapshotIds[0];
        const latestTime = latest ? snapshotIdTime(latest) : undefined;
        const label =
          getUiLanguage() === "en"
            ? `${set.marker.deviceName ?? "Unknown device"} · created ${formatDateTime(set.marker.createdAt)} · ${set.snapshotIds.length} recovery points${
                latestTime ? ` · latest ${formatDateTime(latestTime)}` : ""
              }`
            : `${set.marker.deviceName ?? "未知设备"} · 创建于 ${formatDateTime(set.marker.createdAt)} · ${set.snapshotIds.length} 个恢复点${
                latestTime ? ` · 最近 ${formatDateTime(latestTime)}` : ""
              }`;
        this.seriesSelect.createEl("option", { text: label, value: set.marker.backupSetId });
      }
      const ownSetId = this.plugin.localState.plans[this.plan.id]?.backupSetId;
      const preferred =
        this.sets.find((set) => set.marker.backupSetId === ownSetId)?.marker.backupSetId ??
        this.sets[0]?.marker.backupSetId;
      if (preferred) this.seriesSelect.value = preferred;
      this.seriesSelect.disabled = false;
      this.setStatus(tr(`发现 ${this.sets.length} 个备份系列。`, `Found ${this.sets.length} backup series.`), "ok");
      await this.loadSnapshots();
    } catch (error) {
      this.setStatus(`扫描失败：${describeError(error)}`, "error");
    } finally {
      this.setScanning(false);
    }
  }

  private async loadSnapshots(): Promise<void> {
    const setId = this.seriesSelect.value;
    this.snapshotSelect.empty();
    this.snapshotSelect.disabled = true;
    this.restoreButton.disabled = true;
    this.detailsEl.empty();
    this.repo = undefined;
    this.manifest = undefined;
    if (!setId) return;
    this.setStatus("正在读取恢复点列表…", "info");
    try {
      const repo = this.plugin.createRepository(this.plan, setId);
      const ids = await repo.listSnapshotIds();
      if (ids.length === 0) {
        this.setStatus("这个备份系列中没有任何恢复点。", "error");
        return;
      }
      for (const id of ids) {
        const time = snapshotIdTime(id);
        const rawMode = snapshotIdMode(id);
        const folderLabel = time && rawMode ? makeBackupFolderName(time, rawMode) : id;
        this.snapshotSelect.createEl("option", {
          text: folderLabel,
          value: id,
        });
      }
      this.snapshotSelect.value = ids[0] ?? "";
      this.snapshotSelect.disabled = false;
      this.repo = repo;
      await this.loadDetails();
    } catch (error) {
      this.setStatus(`读取恢复点失败：${describeError(error)}`, "error");
    }
  }

  private async loadDetails(): Promise<void> {
    if (!this.repo) return;
    const id = this.snapshotSelect.value;
    this.restoreButton.disabled = true;
    this.manifest = undefined;
    this.detailsEl.empty();
    this.detailsEl.setText("正在读取并校验恢复点清单…");
    this.setStatus("", "info");
    try {
      const manifest = await this.repo.getSnapshot(id);
      this.manifest = manifest;
      this.detailsEl.empty();
      this.detailsEl.createDiv({
        cls: "snapvault-snapshot-title",
        text: manifest.backupFolderName,
      });
      this.detailsEl.createDiv({
        text: tr(
          `${manifest.files.length} 个文件 · ${formatBytes(manifest.totalBytes)} · ${manifest.directories.length} 个目录`,
          `${manifest.files.length} files · ${formatBytes(manifest.totalBytes)} · ${manifest.directories.length} directories`,
        ),
      });
      this.detailsEl.createDiv({
        text: tr(
          `来源：${manifest.deviceName} · 范围：${profileLabel(manifest.profile)}`,
          `Source: ${manifest.deviceName} · Scope: ${manifest.profile === "notes" ? "Notes and attachments" : "Notes, attachments, and Obsidian configuration"}`,
        ),
      });
      this.detailsEl.createDiv({
        text: tr(
          `相对上一恢复点：新增 ${manifest.stats.added}，修改 ${manifest.stats.modified}，删除 ${manifest.stats.deleted}，未变化 ${manifest.stats.unchanged}`,
          `Compared with previous recovery point: added ${manifest.stats.added}, modified ${manifest.stats.modified}, deleted ${manifest.stats.deleted}, unchanged ${manifest.stats.unchanged}`,
        ),
      });
      if (manifest.warnings.length > 0) {
        this.detailsEl.createDiv({
          cls: "snapvault-snapshot-warning",
          text: tr(
            `清单含 ${manifest.warnings.length} 条提示：${manifest.warnings.slice(0, 2).join("；")}`,
            `Manifest contains ${manifest.warnings.length} warnings: ${manifest.warnings.slice(0, 2).join("; ")}`,
          ),
        });
      }
      this.detailsEl.createDiv({ cls: "snapvault-snapshot-hint", text: "这是完整清单：增量恢复点也可以直接恢复，不需要先套用旧恢复点。" });
      this.restoreButton.disabled = this.plugin.isBusy();
      this.restoreButton.setText(tr("开始恢复", "Start restore"));
      this.setStatus("请确认时间点、恢复位置和可选路径，然后开始恢复。", "info");
    } catch (error) {
      this.detailsEl.setText(tr(`无法使用这个恢复点：${describeError(error)}`, `Cannot use this recovery point: ${describeError(error)}`));
      this.setStatus("清单读取或校验失败，不能从该恢复点恢复。", "error");
    }
  }

  private async restore(): Promise<void> {
    if (!this.manifest) {
      this.setStatus("没有可恢复的清单。", "error");
      return;
    }
    const destinationDir = this.destinationInput.value.trim();
    if (!destinationDir) {
      this.setStatus("请填写恢复到哪个新文件夹。", "error");
      return;
    }
    const selectedPaths = this.pathsInput.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    this.restoreButton.disabled = true;
    this.rescanButton.disabled = true;
    this.seriesSelect.disabled = true;
    this.snapshotSelect.disabled = true;
    this.setStatus("正在准备恢复…", "info");
    try {
      const result = await this.plugin.restoreFromPlan({
        plan: this.plan,
        backupSetId: this.seriesSelect.value,
        snapshotId: this.manifest.id,
        destinationDir,
        ...(selectedPaths.length > 0 ? { selectedPaths } : {}),
      });
      const message = tr(
        `恢复完成：${result.restoredFiles} 个文件、${formatBytes(result.restoredBytes)}，已写入 ${result.destination}。当前知识库未被修改；请在 Obsidian 中用“打开其他仓库”选择这个文件夹。`,
        `Restore complete: ${result.restoredFiles} files, ${formatBytes(result.restoredBytes)}, written to ${result.destination}. Your current vault was not modified; open this folder with “Open another vault” in Obsidian.`,
      );
      this.setStatus(message, "ok");
      new Notice(`SnapVault：${message}`, 10000);
      this.restoreButton.setText("已恢复");
      this.restoreButton.disabled = true;
    } catch (error) {
      this.setStatus(tr(`恢复失败，当前知识库未被修改：${describeError(error)}`, `Restore failed; your current vault was not modified: ${describeError(error)}`), "error");
      new Notice(tr(`SnapVault：恢复失败：${describeError(error)}`, `SnapVault: Restore failed: ${describeError(error)}`), 10000);
      this.restoreButton.setText(tr("重试恢复", "Retry restore"));
      this.restoreButton.disabled = false;
    } finally {
      this.rescanButton.disabled = false;
      this.seriesSelect.disabled = false;
      this.snapshotSelect.disabled = false;
    }
  }

  onClose(): void {
    if (this.pollId !== undefined) window.clearInterval(this.pollId);
    this.contentEl.empty();
  }
}
