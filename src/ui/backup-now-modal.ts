import { App, Modal, Notice, setIcon } from "obsidian";
import type { BackupMode, BackupPlan } from "../core/types";
import type SnapVaultPlugin from "../main";
import { localizeDom, tr } from "../i18n";
import { targetLabel } from "./format";

/**
 * Manual backup confirmation. Full/incremental are selectable options here;
 * nothing starts until the user confirms the choice.
 */
export class BackupNowModal extends Modal {
  private mode: BackupMode;
  private confirmButton: HTMLButtonElement | undefined;

  constructor(
    app: App,
    private readonly plugin: SnapVaultPlugin,
    private readonly plan: BackupPlan,
    private readonly onStarted?: () => void,
  ) {
    super(app);
    const hasHistory = Boolean(plugin.localState.plans[plan.id]?.lastSuccessAt);
    const fullOnly = plan.schedule.strategy === "full-only";
    this.mode = fullOnly || !hasHistory ? "full" : "incremental";
  }

  onOpen(): void {
    const { contentEl } = this;
    this.modalEl.addClass("snapvault-backup-now-modal");
    this.titleEl.setText("立即备份");
    const fullOnly = this.plan.schedule.strategy === "full-only";
    contentEl.createEl("p", {
      cls: "snapvault-modal-intro",
      text: fullOnly
        ? tr(`“${this.plan.name}”设置为仅全量备份，本次手动备份将执行全量备份。`, `“${this.plan.name}” is set to full backups only. This manual run will be a full backup.`)
        : tr(
            `为“${this.plan.name}”选择本次手动备份方式。选择只影响这一次操作，不会改变计划的定时规则。`,
            `Choose the mode for this manual backup of “${this.plan.name}”. This choice affects only this run and does not change the schedule.`,
          ),
    });
    const target = contentEl.createDiv({ cls: "snapvault-target-pill" });
    setIcon(target.createSpan({ cls: "snapvault-target-pill-icon" }), this.plan.target.kind === "oss" ? "cloud" : "hard-drive");
    target.createSpan({ text: targetLabel(this.plan.target) });

    const options = contentEl.createDiv({ cls: "snapvault-mode-options", attr: { role: "radiogroup", "aria-label": "本次备份方式" } });
    const option = (mode: BackupMode, title: string, subtitle: string, recommended?: string): void => {
      const label = options.createEl("label", { cls: "snapvault-mode-option" });
      const input = label.createEl("input", { type: "radio", attr: { name: "snapvault-backup-mode", value: mode } });
      input.checked = this.mode === mode;
      if (input.checked) label.addClass("is-selected");
      const body = label.createDiv({ cls: "snapvault-mode-copy" });
      const heading = body.createDiv({ cls: "snapvault-mode-title" });
      heading.createSpan({ text: title });
      if (mode === "incremental" && !this.plugin.localState.plans[this.plan.id]?.lastSuccessAt) {
        heading.createSpan({ cls: "snapvault-mini-tag", text: "无历史时自动转为全量" });
      } else if (recommended) {
        heading.createSpan({ cls: "snapvault-mini-tag", text: recommended });
      }
      body.createDiv({ cls: "snapvault-mode-desc", text: subtitle });
      input.addEventListener("change", () => {
        if (!input.checked) return;
        this.mode = mode;
        options.querySelectorAll(".snapvault-mode-option").forEach((element) => element.removeClass("is-selected"));
        label.addClass("is-selected");
      });
    };
    option("full", "全量备份", "重新读取全部文件并核对目标端对象，生成完整、可独立校验的恢复点。", fullOnly ? "当前计划仅全量" : "更稳妥");
    if (!fullOnly) {
      option("incremental", "增量备份", "只处理新增、修改、删除和重命名的文件，生成新的完整清单，速度更快、上传更少。", "日常推荐");
    }

    const note = contentEl.createDiv({ cls: "snapvault-mode-note" });
    setIcon(note.createSpan(), "info");
    note.createSpan({ text: "确认后才会开始备份，过程中请保持 Obsidian 打开。关闭应用不会影响已有恢复点。" });
    const status = contentEl.createDiv({ cls: "snapvault-modal-status" });
    const buttons = contentEl.createDiv({ cls: "snapvault-modal-buttons" });
    const cancel = buttons.createEl("button", { text: "取消", cls: "snapvault-btn is-ghost" });
    cancel.addEventListener("click", () => this.close());
    this.confirmButton = buttons.createEl("button", { text: "确定并立即备份", cls: "snapvault-btn is-primary" });
    this.confirmButton.addEventListener("click", () => {
      void this.confirm(status);
    });
    if (this.plugin.isBusy()) {
      this.confirmButton.disabled = true;
      status.setText("已有任务正在运行，请等待完成后再手动备份。");
      status.addClass("is-error");
    }
    localizeDom(this.contentEl);
    localizeDom(this.titleEl);
  }

  private async confirm(status: HTMLElement): Promise<void> {
    if (this.plugin.isBusy()) {
      new Notice(tr("SnapVault：已有任务正在运行，请稍后再试。", "SnapVault: Another task is already running. Please try again later."));
      return;
    }
    if (this.confirmButton) this.confirmButton.disabled = true;
    status.removeClass("is-error", "is-ok");
    status.addClass("is-info");
    status.setText(
      this.mode === "full"
        ? tr("正在开始全量备份…", "Starting full backup…")
        : tr("正在开始增量备份…", "Starting incremental backup…"),
    );
    const pending = this.plugin.runBackupNow(this.plan.id, this.mode);
    this.close();
    this.onStarted?.();
    await pending;
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
