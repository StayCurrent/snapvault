import { setIcon } from "obsidian";
import type { ActiveTask } from "../main";
import { tr } from "../i18n";
import { phaseLabel } from "./format";

function ratio(processed: number | undefined, total: number | undefined): number {
  if (!total || total <= 0 || processed === undefined) return 0;
  return Math.max(0, Math.min(1, processed / total));
}

/** Overall task percentage; file work is mapped into phase-weighted ranges. */
export function taskProgressPercent(active: ActiveTask | null): number {
  if (!active) return 0;
  switch (active.phase) {
    case "preparing":
      return 2;
    case "scanning":
    case "uploading":
      if (active.kind === "backup") return Math.min(84, Math.round(5 + ratio(active.processed, active.total) * 79));
      return Math.round(ratio(active.processed, active.total) * 100);
    case "sealing":
      return 88;
    case "publishing":
      return Math.min(97, Math.round(90 + ratio(active.processed, active.total) * 7));
    case "cleaning":
      return 98;
    case "verifying":
    case "restoring":
      return Math.round(ratio(active.processed, active.total) * 100);
    case "done":
      return 100;
  }
}

function taskTitle(active: ActiveTask): string {
  if (active.kind === "cleanup") return tr("正在彻底清理过期备份", "Purging expired backups");
  if (active.kind === "verify") return tr("验证恢复点", "Verifying recovery point");
  if (active.kind === "restore") return tr("恢复备份", "Restoring backup");
  return active.mode === "full" ? tr("全量备份进行中", "Full backup in progress") : tr("增量备份进行中", "Incremental backup in progress");
}

/**
 * Fixed top-right overlay attached to document.body. It survives closing the
 * SnapVault settings tab or switching Obsidian views because it is independent
 * of the settings DOM and is updated directly by the plugin runner.
 */
export class BackupProgressOverlay {
  private root: HTMLDivElement | null = null;
  private percentEl: HTMLDivElement | null = null;
  private titleEl: HTMLDivElement | null = null;
  private detailEl: HTMLDivElement | null = null;
  private pathEl: HTMLDivElement | null = null;
  private fillEl: HTMLDivElement | null = null;
  private trackEl: HTMLDivElement | null = null;
  private iconWrap: HTMLDivElement | null = null;
  private cancelButton: HTMLButtonElement | null = null;
  private hideTimer: number | undefined;
  private lastPercent = 0;
  private lastTitle = "";
  /** A completed-task banner is announced once; later unrelated UI refreshes must not replay it. */
  private completionShown = false;

  constructor(private readonly onCancel?: () => void) {}

  private mount(): void {
    // Use Obsidian's DOM helpers (not document.createElement) for popout-safe,
    // guideline-compliant construction. createDiv inserts each child directly.
    const root = document.body.createDiv({
      cls: "snapvault-progress-overlay",
      attr: { role: "status", "aria-live": "polite" },
    });
    const top = root.createDiv({ cls: "snapvault-progress-top" });
    this.iconWrap = top.createDiv({ cls: "snapvault-progress-icon" });
    const copy = top.createDiv({ cls: "snapvault-progress-copy" });
    copy.createDiv({ cls: "snapvault-progress-eyebrow", text: "SnapVault" });
    this.titleEl = copy.createDiv({ cls: "snapvault-progress-title" });
    this.percentEl = top.createDiv({ cls: "snapvault-progress-percent" });
    this.trackEl = root.createDiv({
      cls: "snapvault-progress-track",
      attr: { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100" },
    });
    this.fillEl = this.trackEl.createDiv({ cls: "snapvault-progress-fill" });
    this.detailEl = root.createDiv({ cls: "snapvault-progress-detail" });
    this.pathEl = root.createDiv({ cls: "snapvault-progress-path" });
    this.cancelButton = root.createEl("button", { cls: "snapvault-progress-cancel", text: tr("终止本次备份", "Stop backup") });
    this.cancelButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.onCancel?.();
    });
    this.root = root;
  }

  private paint(icon: "archive-restore" | "shield-check" | "folder-open" | "trash-2", title: string, detail: string, path: string, percent: number): void {
    if (!this.root || !this.percentEl || !this.titleEl || !this.detailEl || !this.pathEl || !this.fillEl || !this.trackEl) return;
    this.root.toggleClass("is-visible", true);
    setIcon(this.iconWrap!, icon);
    this.titleEl.textContent = title;
    this.percentEl.textContent = `${percent}%`;
    this.fillEl.setCssStyles({ width: `${percent}%` });
    this.trackEl.setAttribute("aria-valuenow", String(percent));
    this.detailEl.textContent = detail;
    this.pathEl.textContent = path;
    this.lastPercent = percent;
    this.lastTitle = title;
  }

  update(active: ActiveTask | null): void {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    if (this.hideTimer !== undefined) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = undefined;
    }
    if (!active) {
      this.cancelButton?.removeClass("is-visible");
      if (this.root && this.lastPercent >= 100 && !this.completionShown) {
        this.completionShown = true;
        const completedTitle = tr(this.lastTitle.replace("进行中", "完成"), this.lastTitle.replace(" in progress", " complete").replace("Verifying recovery point", "Recovery point verified").replace("Restoring backup", "Restore complete"));
        this.paint(
          "shield-check",
          completedTitle,
          `${this.detailEl?.textContent ?? ""}`,
          this.pathEl?.textContent ?? "",
          100,
        );
        this.hideTimer = window.setTimeout(() => {
          if (this.root) this.root.removeClass("is-visible");
          this.hideTimer = undefined;
        }, 1500);
      } else if (this.root) {
        this.root.removeClass("is-visible");
      }
      return;
    }
    if (!this.root) this.mount();
    this.completionShown = false;
    const canCancel = active.kind === "backup" && !active.cancelling && ["preparing", "scanning", "uploading"].includes(active.phase);
    this.cancelButton?.toggleClass("is-visible", canCancel);
    if (this.cancelButton) {
      this.cancelButton.disabled = active.cancelling === true;
      this.cancelButton.setText(active.cancelling ? tr("正在终止…", "Stopping…") : tr("终止本次备份", "Stop backup"));
    }
    const percent = taskProgressPercent(active);
    const icon =
      active.kind === "backup"
        ? "archive-restore"
        : active.kind === "verify"
          ? "shield-check"
          : active.kind === "cleanup"
            ? "trash-2"
            : "folder-open";
    const detail = `${active.planName} · ${phaseLabel(active.phase)}${
      active.processed !== undefined && active.total ? ` · ${active.processed}/${active.total}` : ""
    }`;
    this.paint(icon, taskTitle(active), detail, active.currentPath ?? "", percent);
  }

  destroy(): void {
    if (this.hideTimer !== undefined) window.clearTimeout(this.hideTimer);
    this.hideTimer = undefined;
    this.root?.remove();
    this.root = null;
    this.percentEl = null;
    this.titleEl = null;
    this.detailEl = null;
    this.pathEl = null;
    this.fillEl = null;
    this.trackEl = null;
    this.iconWrap = null;
    this.cancelButton = null;
    this.lastPercent = 0;
    this.completionShown = false;
  }
}
