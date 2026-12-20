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
  private hideTimer: number | undefined;
  private lastPercent = 0;
  private lastTitle = "";

  private mount(): void {
    const root = document.createElement("div");
    root.className = "snapvault-progress-overlay";
    root.setAttribute("role", "status");
    root.setAttribute("aria-live", "polite");
    const top = document.createElement("div");
    top.className = "snapvault-progress-top";
    this.iconWrap = document.createElement("div");
    this.iconWrap.className = "snapvault-progress-icon";
    const copy = document.createElement("div");
    copy.className = "snapvault-progress-copy";
    const eyebrow = document.createElement("div");
    eyebrow.className = "snapvault-progress-eyebrow";
    eyebrow.textContent = "SnapVault";
    this.titleEl = document.createElement("div");
    this.titleEl.className = "snapvault-progress-title";
    this.percentEl = document.createElement("div");
    this.percentEl.className = "snapvault-progress-percent";
    copy.append(eyebrow, this.titleEl);
    top.append(this.iconWrap, copy, this.percentEl);
    this.trackEl = document.createElement("div");
    this.trackEl.className = "snapvault-progress-track";
    this.trackEl.setAttribute("role", "progressbar");
    this.trackEl.setAttribute("aria-valuemin", "0");
    this.trackEl.setAttribute("aria-valuemax", "100");
    this.fillEl = document.createElement("div");
    this.fillEl.className = "snapvault-progress-fill";
    this.trackEl.append(this.fillEl);
    this.detailEl = document.createElement("div");
    this.detailEl.className = "snapvault-progress-detail";
    this.pathEl = document.createElement("div");
    this.pathEl.className = "snapvault-progress-path";
    root.append(top, this.trackEl, this.detailEl, this.pathEl);
    document.body.append(root);
    this.root = root;
  }

  private paint(icon: "archive-restore" | "shield-check" | "folder-open", title: string, detail: string, path: string, percent: number): void {
    if (!this.root || !this.percentEl || !this.titleEl || !this.detailEl || !this.pathEl || !this.fillEl || !this.trackEl) return;
    this.root.style.display = "flex";
    setIcon(this.iconWrap!, icon);
    this.titleEl.textContent = title;
    this.percentEl.textContent = `${percent}%`;
    this.fillEl.style.width = `${percent}%`;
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
      if (this.root && this.lastPercent >= 100) {
        const completedTitle = tr(this.lastTitle.replace("进行中", "完成"), this.lastTitle.replace(" in progress", " complete").replace("Verifying recovery point", "Recovery point verified").replace("Restoring backup", "Restore complete"));
        this.paint(
          "shield-check",
          completedTitle,
          `${this.detailEl?.textContent ?? ""}`,
          this.pathEl?.textContent ?? "",
          100,
        );
        this.hideTimer = window.setTimeout(() => {
          if (this.root) this.root.style.display = "none";
          this.hideTimer = undefined;
        }, 1500);
      } else if (this.root) {
        this.root.style.display = "none";
      }
      return;
    }
    if (!this.root) this.mount();
    const percent = taskProgressPercent(active);
    const icon = active.kind === "backup" ? "archive-restore" : active.kind === "verify" ? "shield-check" : "folder-open";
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
    this.lastPercent = 0;
  }
}
