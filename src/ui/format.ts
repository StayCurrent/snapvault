import type { ActiveTask } from "../main";
import { formatLocalDateTime, profileLabel } from "../core/format";
import { nextScheduledAt } from "../core/schedule";
import type {
  BackupPlan,
  BackupProgress,
  PlanRuntimeState,
  ReadableBackupMode,
  TargetConfig,
  TimeSpan,
} from "../core/types";
import { getUiLanguage, tr } from "../i18n";

export function formatDateTime(value: string | number | Date | undefined): string {
  if (value === undefined) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.valueOf())) return "—";
  return formatLocalDateTime(date);
}

export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function targetLabel(target: TargetConfig): string {
  if (target.kind === "local") return `${tr("备份到的目标文件夹", "Backup destination folder")} · ${target.path}`;
  return `Alibaba Cloud OSS · ${target.bucket}${target.prefix ? `/${target.prefix}` : ""} · ${target.region}`;
}

export function durationLabel(span: TimeSpan): string {
  const unitZh = span.unit === "day" ? "天" : span.unit === "hour" ? "小时" : "分钟";
  const unitEn = span.unit === "day" ? (span.value === 1 ? "day" : "days") : span.unit === "hour" ? (span.value === 1 ? "hour" : "hours") : span.value === 1 ? "minute" : "minutes";
  return tr(`${span.value} ${unitZh}`, `${span.value} ${unitEn}`);
}

export function scheduleSummary(plan: BackupPlan): string {
  const full =
    plan.schedule.fullMode === "interval"
      ? tr(
          `全量：每 ${durationLabel(plan.schedule.fullEvery)}（首次启动为锚点）`,
          `Full: every ${durationLabel(plan.schedule.fullEvery)} (anchored to first start)`,
        )
      : tr(
          `全量：每 ${durationLabel(plan.schedule.fullEvery)} 启动后检查，延迟 ${plan.schedule.startupDelaySeconds} 秒执行`,
          `Full: startup check every ${durationLabel(plan.schedule.fullEvery)}, runs ${plan.schedule.startupDelaySeconds}s after startup`,
        );
  const incremental =
    plan.schedule.strategy === "full-and-incremental" && plan.schedule.incrementalEvery
      ? tr(
          ` · 定时增量：全量后每 ${durationLabel(plan.schedule.incrementalEvery)}`,
          ` · Incremental: every ${durationLabel(plan.schedule.incrementalEvery)} after each full`,
        )
      : "";
  return `${tr(plan.schedule.strategy === "full-only" ? "仅全量" : "全量+增量", plan.schedule.strategy === "full-only" ? "Full only" : "Full + incremental")} · ${full}${incremental}`;
}

export function scheduleDetail(plan: BackupPlan, runtime: PlanRuntimeState | undefined, nowMs = Date.now()): string {
  if (!plan.enabled) return tr("自动备份已暂停；仍可手动备份。", "Automatic backups are paused; manual backup is still available.");
  if (runtime?.lastError && runtime.nextRetryAt) {
    return tr(`下次自动重试：${formatDateTime(runtime.nextRetryAt)}`, `Next automatic retry: ${formatDateTime(runtime.nextRetryAt)}`);
  }
  const next = nextScheduledAt(plan, runtime);
  let nextText = "";
  if (next) {
    nextText =
      next.getTime() <= nowMs
        ? tr("自动备份已到计划时间，将在 Obsidian 运行时尽快执行。", "Automatic backup is due and will run as soon as Obsidian is available.")
        : tr(`下次自动备份约：${formatDateTime(next)}`, `Next automatic backup around: ${formatDateTime(next)}`);
  }
  if (plan.schedule.fullMode === "startup-catchup") {
    const rule = tr(
      `全量启动检查：距上次全量满 ${durationLabel(plan.schedule.fullEvery)} 且尚未执行时，启动后 ${plan.schedule.startupDelaySeconds} 秒执行`,
      `Startup full check: if ${durationLabel(plan.schedule.fullEvery)} has elapsed since the last full and it has not run yet, start ${plan.schedule.startupDelaySeconds}s after Obsidian opens`,
    );
    return nextText ? `${nextText} · ${rule}` : rule;
  }
  if (nextText) return nextText;
  return tr(
    `全量周期：每 ${durationLabel(plan.schedule.fullEvery)}（首次启动/启用为锚点）`,
    `Full interval: every ${durationLabel(plan.schedule.fullEvery)} (anchored to first start/enable)`,
  );
}

export function retentionSummary(plan: BackupPlan): string {
  return tr(
    `保留 ${plan.retention.days} 天 · 至少保留 ${plan.retention.minPoints} 个恢复点`,
    `Keep ${plan.retention.days} days · at least ${plan.retention.minPoints} recovery points`,
  );
}

export function scopeSummary(plan: BackupPlan): string {
  if (getUiLanguage() === "zh") return profileLabel(plan.profile);
  return plan.profile === "notes" ? "Notes and attachments" : "Notes, attachments, and Obsidian configuration";
}

export function readableModeLabel(mode: ReadableBackupMode): string {
  if (mode === "all") return tr("全部文件", "All files");
  if (mode === "markdown") return tr("仅 Markdown", "Markdown only");
  if (mode === "delta-markdown") return tr("仅本次变化的 Markdown", "Changed Markdown only");
  if (mode === "delta-all") return tr("仅本次变化的全部文件", "Changed files only");
  return tr("关闭", "Off");
}

export function readableSummary(plan: BackupPlan): string {
  if (plan.readableBackups === "off") return tr("可读文件夹关闭", "Readable folders off");
  return tr(`可读备份文件夹：${readableModeLabel(plan.readableBackups)}`, `Readable backup folders: ${readableModeLabel(plan.readableBackups)}`);
}

export interface StatusView {
  label: string;
  tone: "ok" | "error" | "warning" | "muted" | "active";
}

export function statusView(
  plan: BackupPlan,
  runtime: PlanRuntimeState | undefined,
  active: ActiveTask | null,
): StatusView {
  if (active?.planId === plan.id) {
    if (active.kind === "backup" && active.cancelling) return { label: tr("正在终止备份", "Stopping backup"), tone: "warning" };
    const label =
      active.kind === "backup"
        ? tr("正在备份", "Backing up")
        : active.kind === "verify"
          ? tr("正在验证", "Verifying")
          : active.kind === "cleanup"
            ? tr("正在清理", "Cleaning up")
            : tr("正在恢复", "Restoring");
    return { label, tone: "active" };
  }
  if (!plan.enabled) return { label: tr("已暂停", "Paused"), tone: "muted" };
  if (runtime?.lastIncompleteAt) return { label: tr("上次备份不完整", "Last backup incomplete"), tone: "warning" };
  if (runtime?.lastError) return { label: tr("上次失败", "Last run failed"), tone: "error" };
  if (!runtime?.lastSuccessAt) return { label: tr("等待首次备份", "Waiting for first backup"), tone: "warning" };
  return { label: tr("已保护", "Protected"), tone: "ok" };
}

export function phaseLabel(phase: BackupProgress["phase"]): string {
  switch (phase) {
    case "preparing":
      return tr("准备中", "Preparing");
    case "scanning":
      return tr("扫描文件", "Scanning files");
    case "uploading":
      return tr("上传对象", "Uploading objects");
    case "sealing":
      return tr("写入恢复点清单", "Writing recovery manifest");
    case "publishing":
      return tr("生成可读备份文件夹", "Publishing readable folder");
    case "cleaning":
      return tr("清理过期恢复点", "Cleaning expired recovery points");
    case "verifying":
      return tr("下载回读验证", "Downloading for verification");
    case "restoring":
      return tr("下载并校验文件", "Downloading and verifying files");
    case "done":
      return tr("完成", "Complete");
  }
}

export function activeDescription(active: ActiveTask): string {
  const progress = active.total && active.processed !== undefined ? ` · ${active.processed}/${active.total}` : "";
  if (active.kind === "backup") {
    const mode = active.mode === "full" ? tr("全量", "full") : tr("增量", "incremental");
    return tr(`${phaseLabel(active.phase)}（${mode}备份）${progress}`, `${phaseLabel(active.phase)} (${mode} backup)${progress}`);
  }
  return `${phaseLabel(active.phase)}${progress}`;
}

export function runtimeLine(plan: BackupPlan, runtime: PlanRuntimeState | undefined): string {
  if (!runtime?.lastSuccessAt) return tr("尚未成功创建恢复点。", "No recovery point has been created successfully yet.");
  const mode = runtime.lastSuccessMode === "full" ? tr("全量", "full") : tr("增量", "incremental");
  const uploaded =
    runtime.lastUploadedObjects !== undefined
      ? tr(
          ` · 上次上传 ${runtime.lastUploadedObjects} 个对象（${formatBytes(runtime.lastUploadedBytes)}）`,
          ` · Last upload: ${runtime.lastUploadedObjects} objects (${formatBytes(runtime.lastUploadedBytes)})`,
        )
      : "";
  return tr(
    `上次成功：${formatDateTime(runtime.lastSuccessAt)}（${mode}）${uploaded}`,
    `Last success: ${formatDateTime(runtime.lastSuccessAt)} (${mode})${uploaded}`,
  );
}

export function verificationLine(runtime: PlanRuntimeState | undefined): string {
  if (!runtime?.lastVerifiedAt) return tr("恢复点尚未做过下载回读验证。", "The recovery point has not been download-verified yet.");
  return tr(
    `上次验证：${runtime.lastVerifyOk ? "通过" : "未通过"} · ${formatDateTime(runtime.lastVerifiedAt)}${runtime.lastVerifySummary ? ` · ${runtime.lastVerifySummary}` : ""}`,
    `Last verification: ${runtime.lastVerifyOk ? "passed" : "failed"} · ${formatDateTime(runtime.lastVerifiedAt)}${runtime.lastVerifySummary ? ` · ${runtime.lastVerifySummary}` : ""}`,
  );
}

export function cleanupLine(runtime: PlanRuntimeState | undefined): string {
  if (!runtime?.lastCleanupAt) {
    return tr(
      "保留清理：将在下一次成功备份后检查过期恢复点。",
      "Retention cleanup: expired recovery points are checked after the next successful backup.",
    );
  }
  const pendingTrash = runtime.lastCleanupPendingTrash ?? 0;
  const pendingGc = runtime.lastCleanupPendingGc ?? 0;
  const pendingBytes = formatBytes(runtime.lastCleanupPendingGcBytes ?? 0);
  if (pendingTrash === 0 && pendingGc === 0) {
    return tr(
      `保留清理：${formatDateTime(runtime.lastCleanupAt)} 已检查，没有待回收恢复点或待 GC 对象。`,
      `Retention cleanup: checked ${formatDateTime(runtime.lastCleanupAt)}; no recovery points or objects are waiting.`,
    );
  }
  return tr(
    `保留清理：待回收 ${pendingTrash} 个恢复点 · 待 GC ${pendingGc} 个对象（${pendingBytes}）· 最近清理 ${formatDateTime(runtime.lastCleanupAt)}`,
    `Retention cleanup: ${pendingTrash} recovery points in trash · ${pendingGc} objects awaiting GC (${pendingBytes}) · last checked ${formatDateTime(runtime.lastCleanupAt)}`,
  );
}
