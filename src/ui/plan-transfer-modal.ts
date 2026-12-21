import { App, Modal, Notice, setIcon } from "obsidian";
import { describeError } from "../core/errors";
import { serializePlanExport } from "../core/plan-transfer";
import type { BackupPlan, OssCredential } from "../core/types";
import { localizeDom, localizeText, tr } from "../i18n";
import type SnapVaultPlugin from "../main";
import { targetLabel } from "./format";

/** Choose plans/subset, then download JSON; sensitive credentials are opt-in and off by default. */
export class ExportPlansModal extends Modal {
  private readonly selected: Set<string>;
  private includeSecrets = false;
  private countEl!: HTMLElement;
  private secretCountEl!: HTMLElement;
  private sensitiveBox!: HTMLElement;
  private exportButton!: HTMLButtonElement;

  constructor(app: App, private readonly plugin: SnapVaultPlugin, private readonly plans: BackupPlan[]) {
    super(app);
    this.selected = new Set(plans.map((plan) => plan.id));
  }

  onOpen(): void {
    this.modalEl.addClass("snapvault-transfer-dialog");
    this.titleEl.setText(tr("导出备份计划", "Export backup plans"));
    this.contentEl.addClass("snapvault-transfer-modal", "snapvault-export-modal");
    this.contentEl.createEl("p", {
      cls: "snapvault-transfer-intro",
      text: tr(
        "选择要导出的计划。默认全选；取消勾选即可只导出需要的计划。导出文件只包含计划配置，可带到另一台设备导入。",
        "Choose the plans to export. All are selected by default; clear a checkbox to export only what you need. The file contains configuration only and can be imported on another device.",
      ),
    });
    const security = this.contentEl.createDiv({ cls: "snapvault-transfer-notice" });
    setIcon(security.createSpan({ cls: "snapvault-transfer-notice-icon" }), "shield-check");
    security.createSpan({
      text: tr(
        "默认导出：名称、目标位置、备份范围、可读文件夹模式、定时规则和保留策略。默认不包含任何 OSS AccessKey、AccessKey Secret 或 Security Token，也不包含备份文件、恢复历史或本机运行状态。",
        "Exported by default: name, destination, backup scope, readable-folder mode, schedule and retention. No OSS AccessKey ID, AccessKey Secret or security token is included by default, nor are backup files, recovery history or local runtime state.",
      ),
    });

    this.sensitiveBox = this.contentEl.createEl("label", { cls: "snapvault-transfer-sensitive" });
    const secretCheckbox = this.sensitiveBox.createEl("input", { cls: "snapvault-transfer-checkbox snapvault-sensitive-checkbox" });
    secretCheckbox.type = "checkbox";
    secretCheckbox.checked = false;
    secretCheckbox.addEventListener("change", () => {
      this.includeSecrets = secretCheckbox.checked;
      this.refreshSelection();
    });
    const sensitiveCopy = this.sensitiveBox.createDiv({ cls: "snapvault-sensitive-copy" });
    sensitiveCopy.createDiv({
      cls: "snapvault-sensitive-title",
      text: tr(
        "同时导出 OSS 访问凭据（敏感，默认关闭）",
        "Also export OSS access credentials (sensitive, off by default)",
      ),
    });
    sensitiveCopy.createDiv({
      cls: "snapvault-sensitive-desc",
      text: tr(
        "开启后，所选 OSS 计划已保存在本机的 AccessKey ID、AccessKey Secret 和 Security Token（如有）会以明文写入导出 JSON，任何得到文件的人都可以使用。请仅在安全迁移时开启，导入后妥善保管或删除文件。",
        "When enabled, the saved AccessKey ID, AccessKey Secret and Security Token (if any) of selected OSS plans are written to the JSON as plain text. Anyone who obtains the file can use them. Enable only for a secure migration, store it safely, and delete it after import.",
      ),
    });
    this.secretCountEl = sensitiveCopy.createDiv({ cls: "snapvault-sensitive-count" });

    const toolbar = this.contentEl.createDiv({ cls: "snapvault-transfer-toolbar" });
    this.countEl = toolbar.createSpan({ cls: "snapvault-transfer-count" });
    const tools = toolbar.createDiv({ cls: "snapvault-transfer-tools" });
    const allButton = tools.createEl("button", {
      cls: "snapvault-btn is-secondary",
      text: tr("全选", "Select all"),
    });
    const noneButton = tools.createEl("button", {
      cls: "snapvault-btn is-secondary",
      text: tr("全不选", "Clear all"),
    });

    const list = this.contentEl.createDiv({ cls: "snapvault-transfer-list" });
    for (const plan of this.plans) {
      const label = list.createEl("label", { cls: "snapvault-transfer-option" });
      const checkbox = label.createEl("input", { cls: "snapvault-transfer-checkbox" });
      checkbox.type = "checkbox";
      checkbox.checked = true;
      checkbox.dataset.planId = plan.id;
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) this.selected.add(plan.id);
        else this.selected.delete(plan.id);
        this.refreshSelection();
      });
      const icon = label.createDiv({ cls: "snapvault-transfer-option-icon" });
      setIcon(icon, plan.target.kind === "oss" ? "cloud" : "hard-drive");
      const copy = label.createDiv({ cls: "snapvault-transfer-option-copy" });
      copy.createDiv({ cls: "snapvault-transfer-option-name", text: plan.name });
      copy.createDiv({ cls: "snapvault-transfer-option-target", text: targetLabel(plan.target) });
      label.createSpan({
        cls: "snapvault-transfer-kind",
        text: plan.target.kind === "oss" ? "OSS" : tr("本地", "Local"),
      });
    }
    allButton.addEventListener("click", () => {
      this.selected.clear();
      for (const plan of this.plans) this.selected.add(plan.id);
      list.querySelectorAll<HTMLInputElement>(".snapvault-transfer-checkbox").forEach((checkbox) => {
        checkbox.checked = true;
      });
      this.refreshSelection();
    });
    noneButton.addEventListener("click", () => {
      this.selected.clear();
      list.querySelectorAll<HTMLInputElement>(".snapvault-transfer-checkbox").forEach((checkbox) => {
        checkbox.checked = false;
      });
      this.refreshSelection();
    });

    const footer = this.contentEl.createDiv({ cls: "snapvault-modal-buttons snapvault-transfer-buttons" });
    const cancel = footer.createEl("button", { cls: "snapvault-btn is-ghost", text: tr("取消", "Cancel") });
    this.exportButton = footer.createEl("button", { cls: "snapvault-btn is-primary", text: tr("导出所选计划", "Export selected") });
    cancel.addEventListener("click", () => this.close());
    this.exportButton.addEventListener("click", () => this.exportSelected());
    this.refreshSelection();
    localizeDom(this.contentEl);
    localizeDom(this.titleEl);
  }

  private refreshSelection(): void {
    this.countEl.setText(tr(`已选择 ${this.selected.size} / ${this.plans.length} 个计划`, `${this.selected.size} of ${this.plans.length} plans selected`));
    this.exportButton.disabled = this.selected.size === 0;
    this.sensitiveBox?.toggleClass("is-enabled", this.includeSecrets);
    if (this.secretCountEl) {
      const available = this.plans.filter(
        (plan) => this.selected.has(plan.id) && plan.target.kind === "oss" && this.plugin.hasOssCredential(plan.id),
      ).length;
      this.secretCountEl.setText(
        this.includeSecrets
          ? available > 0
            ? tr(
                `将包含 ${available} 个所选 OSS 计划的明文凭据。`,
                `Plain-text credentials for ${available} selected OSS ${available === 1 ? "plan" : "plans"} will be included.`,
              )
            : tr("所选计划中没有可用的已保存 OSS 凭据；文件仍不会包含其他秘密。", "No saved OSS credentials are available for the selected plans; no other secrets will be included.")
          : tr("当前不包含任何访问凭据或令牌。", "No access credentials or tokens are currently included."),
      );
    }
  }

  private exportSelected(): void {
    const selected = this.plans.filter((plan) => this.selected.has(plan.id));
    if (selected.length === 0) return;
    try {
      const content = serializePlanExport(selected, new Date(), {
        includeSecrets: this.includeSecrets,
        getCredential: (planId) => this.plugin.getOssCredential(planId),
      });
      const filename = `snapvault-plans-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
      const url = URL.createObjectURL(new Blob([content], { type: "application/json;charset=utf-8" }));
      const anchor = document.body.createEl("a", { cls: "snapvault-hidden-download" });
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      new Notice(
        this.includeSecrets
          ? tr(
              `SnapVault：已生成导出文件（${selected.length} 个计划，包含明文敏感凭据）。请立即妥善保管文件，导入后删除。`,
              `SnapVault: Export generated for ${selected.length} ${selected.length === 1 ? "plan" : "plans"} with plain-text credentials. Store it securely and delete it after import.`,
            )
          : tr(
              `SnapVault：已生成导出文件（${selected.length} 个计划）。文件不包含 OSS 凭据或备份内容。`,
              `SnapVault: Export file generated for ${selected.length} ${selected.length === 1 ? "plan" : "plans"}. It contains no OSS credentials or backup contents.`,
            ),
        this.includeSecrets ? 12000 : 8000,
      );
      this.close();
    } catch (error) {
      new Notice(`SnapVault: ${localizeText(describeError(error))}`, 10000);
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/** Review a validated import before adding paused plans. */
export class ImportPlansModal extends Modal {
  private readonly selected: Set<string>;
  private countEl!: HTMLElement;
  private confirmButton!: HTMLButtonElement;

  constructor(
    app: App,
    private readonly plugin: SnapVaultPlugin,
    private readonly fileName: string,
    private readonly plans: BackupPlan[],
    private readonly credentials: Record<string, OssCredential>,
    private readonly onImported: () => void,
  ) {
    super(app);
    this.selected = new Set(plans.map((plan) => plan.id));
  }

  onOpen(): void {
    this.modalEl.addClass("snapvault-transfer-dialog");
    this.titleEl.setText(tr("导入备份计划", "Import backup plans"));
    this.contentEl.addClass("snapvault-transfer-modal", "snapvault-import-modal");
    this.contentEl.createEl("p", {
      cls: "snapvault-transfer-intro",
      text: tr(
        `从“${this.fileName}”读取到 ${this.plans.length} 个备份计划。默认全选；勾选你想导入的计划即可只导入其中一部分。导入会创建新计划，不会覆盖现有计划。`,
        `Found ${this.plans.length} ${this.plans.length === 1 ? "backup plan" : "backup plans"} in “${this.fileName}”. All are selected by default; choose the plans you want to import to bring in only a subset. Import creates new plans and never overwrites existing ones.`,
      ),
    });
    const credentialCount = this.plans.filter((plan) => plan.target.kind === "oss" && this.credentials[plan.id]).length;
    const notice = this.contentEl.createDiv({ cls: "snapvault-transfer-notice" });
    setIcon(notice.createSpan({ cls: "snapvault-transfer-notice-icon" }), credentialCount > 0 ? "key-round" : "info");
    notice.createSpan({
      text: credentialCount > 0
        ? tr(
            `此导出文件包含明文敏感凭据（${credentialCount} 个 OSS 计划）。只有勾选并确认导入的计划才会写入本机 Obsidian SecretStorage；请妥善保管或删除此文件。所有导入计划仍为暂停状态，检查后再启用；备份历史与本地运行状态不会导入。`,
            `This export contains plain-text sensitive credentials for ${credentialCount} OSS ${credentialCount === 1 ? "plan" : "plans"}. Only checked plans that you confirm will have their credentials stored in local Obsidian SecretStorage; store or delete this file securely. Every imported plan starts paused. Backup history and local runtime state are not imported.`,
          )
        : tr(
            "导入后全部处于暂停状态，不会自动开始备份。文件不包含 OSS 凭据；OSS 计划需要打开“编辑”重新填写 AccessKey 后才能启用。也不包含备份历史或本地运行状态。",
            "Imported plans start paused and never auto-run. OSS credentials are not in the file: edit each OSS plan to enter its AccessKey before enabling it. Backup history and local runtime state are not imported.",
          ),
    });
    const toolbar = this.contentEl.createDiv({ cls: "snapvault-transfer-toolbar" });
    this.countEl = toolbar.createSpan({ cls: "snapvault-transfer-count" });
    const tools = toolbar.createDiv({ cls: "snapvault-transfer-tools" });
    const allButton = tools.createEl("button", { cls: "snapvault-btn is-secondary", text: tr("全选", "Select all") });
    const noneButton = tools.createEl("button", { cls: "snapvault-btn is-secondary", text: tr("全不选", "Clear all") });
    const list = this.contentEl.createDiv({ cls: "snapvault-transfer-list" });
    for (const plan of this.plans) {
      const row = list.createEl("label", { cls: "snapvault-transfer-option" });
      const checkbox = row.createEl("input", { cls: "snapvault-transfer-checkbox" });
      checkbox.type = "checkbox";
      checkbox.checked = true;
      checkbox.dataset.planId = plan.id;
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) this.selected.add(plan.id);
        else this.selected.delete(plan.id);
        this.refreshSelection();
      });
      const icon = row.createDiv({ cls: "snapvault-transfer-option-icon" });
      setIcon(icon, plan.target.kind === "oss" ? "cloud" : "hard-drive");
      const copy = row.createDiv({ cls: "snapvault-transfer-option-copy" });
      copy.createDiv({ cls: "snapvault-transfer-option-name", text: plan.name });
      copy.createDiv({ cls: "snapvault-transfer-option-target", text: targetLabel(plan.target) });
      const badges = row.createDiv({ cls: "snapvault-transfer-badges" });
      badges.createSpan({ cls: "snapvault-transfer-kind", text: plan.target.kind === "oss" ? "OSS" : tr("本地", "Local") });
      if (plan.target.kind === "oss") {
        const hasCredential = Boolean(this.credentials[plan.id]);
        badges.createSpan({
          cls: `snapvault-transfer-kind ${hasCredential ? "is-secret-included" : "is-secret-missing"}`,
          text: hasCredential ? tr("含凭据", "Credentials included") : tr("需填写凭据", "Credentials required"),
        });
      }
    }
    allButton.addEventListener("click", () => {
      this.selected.clear();
      for (const plan of this.plans) this.selected.add(plan.id);
      list.querySelectorAll<HTMLInputElement>(".snapvault-transfer-checkbox").forEach((checkbox) => {
        checkbox.checked = true;
      });
      this.refreshSelection();
    });
    noneButton.addEventListener("click", () => {
      this.selected.clear();
      list.querySelectorAll<HTMLInputElement>(".snapvault-transfer-checkbox").forEach((checkbox) => {
        checkbox.checked = false;
      });
      this.refreshSelection();
    });
    const footer = this.contentEl.createDiv({ cls: "snapvault-modal-buttons snapvault-transfer-buttons" });
    const cancel = footer.createEl("button", { cls: "snapvault-btn is-ghost", text: tr("取消", "Cancel") });
    this.confirmButton = footer.createEl("button", { cls: "snapvault-btn is-primary is-add-plan" });
    cancel.addEventListener("click", () => this.close());
    this.confirmButton.addEventListener("click", () => {
      void (async () => {
        const selected = this.plans.filter((plan) => this.selected.has(plan.id));
        if (selected.length === 0) return;
        cancel.disabled = true;
        this.confirmButton.disabled = true;
        try {
          const savedCredentials = selected.filter((plan) => plan.target.kind === "oss" && this.credentials[plan.id]).length;
          const imported = await this.plugin.importPlanConfigurations(selected, this.credentials);
          new Notice(
            savedCredentials > 0
              ? tr(
                  `SnapVault：已导入 ${imported.length} 个备份计划（暂停），其中 ${savedCredentials} 个 OSS 计划的凭据已保存到本机密钥存储。请检查后再启用。`,
                  `SnapVault: Imported ${imported.length} paused ${imported.length === 1 ? "plan" : "plans"}; credentials for ${savedCredentials} OSS ${savedCredentials === 1 ? "plan were" : "plans were"} saved to local secret storage. Review before enabling.`,
                )
              : tr(
                  `SnapVault：已导入 ${imported.length} 个备份计划，全部为暂停状态。请检查配置后再启用。`,
                  `SnapVault: Imported ${imported.length} ${imported.length === 1 ? "backup plan" : "backup plans"}, all paused. Review the configuration before enabling.`,
                ),
            savedCredentials > 0 ? 12000 : 9000,
          );
          this.close();
          this.onImported();
        } catch (error) {
          new Notice(`SnapVault: ${localizeText(describeError(error))}`, 10000);
          cancel.disabled = false;
          this.confirmButton.disabled = false;
        }
      })();
    });
    this.refreshSelection();
    localizeDom(this.contentEl);
    localizeDom(this.titleEl);
  }

  private refreshSelection(): void {
    const count = this.selected.size;
    this.countEl.setText(tr(`已选择 ${count} / ${this.plans.length} 个计划`, `${count} of ${this.plans.length} plans selected`));
    this.confirmButton.disabled = count === 0;
    this.confirmButton.setText(
      count > 0
        ? tr(`导入 ${count} 个计划（暂停）`, `Import ${count} ${count === 1 ? "plan" : "plans"} (paused)`)
        : tr("请先选择要导入的计划", "Select plans to import"),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
