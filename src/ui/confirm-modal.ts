import { App, Modal, Notice } from "obsidian";
import { describeError } from "../core/errors";
import { localizeDom, localizeText } from "../i18n";

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

export class ConfirmModal extends Modal {
  constructor(app: App, private readonly options: ConfirmOptions) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(this.options.title);
    this.contentEl.addClass("snapvault-confirm-modal");
    for (const paragraph of this.options.message.split("\n")) {
      this.contentEl.createEl("p", { text: paragraph });
    }
    const buttons = this.contentEl.createDiv({ cls: "snapvault-modal-buttons" });
    const cancel = buttons.createEl("button", { text: "取消", cls: "snapvault-btn is-ghost" });
    const confirm = buttons.createEl("button", {
      text: this.options.confirmLabel,
      cls: this.options.danger ? "snapvault-btn is-danger-filled" : "snapvault-btn is-primary",
    });
    cancel.addEventListener("click", () => this.close());
    confirm.addEventListener("click", () => {
      void (async () => {
        cancel.disabled = true;
        confirm.disabled = true;
        try {
          await this.options.onConfirm();
          this.close();
        } catch (error) {
          new Notice(`SnapVault: ${localizeText(describeError(error))}`, 10000);
          cancel.disabled = false;
          confirm.disabled = false;
        }
      })();
    });
    localizeDom(this.contentEl);
    localizeDom(this.titleEl);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
