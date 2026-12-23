import { App, Notice, PluginSettingTab, Setting, setIcon } from "obsidian";
import { describeError, SnapVaultError } from "../core/errors";
import { parsePlanExport } from "../core/plan-transfer";
import { selectExpiredSnapshots } from "../core/retention";
import type { BackupPlan } from "../core/types";
import { getUiLanguage, localizeDom, localizeText, tr } from "../i18n";
import type SnapVaultPlugin from "../main";
import { BackupNowModal } from "./backup-now-modal";
import { ConfirmModal } from "./confirm-modal";
import {
  activeDescription,
  cleanupLine,
  formatDateTime,
  readableSummary,
  retentionSummary,
  runtimeLine,
  scheduleDetail,
  scheduleSummary,
  scopeSummary,
  statusView,
  targetLabel,
  verificationLine,
} from "./format";
import { PlanModal } from "./plan-modal";
import { SNAPVAULT_ICON_ID } from "./logo";
import { RestoreModal } from "./restore-modal";
import { ExportPlansModal, ImportPlansModal } from "./plan-transfer-modal";

interface LiveCard {
  badge: HTMLElement;
  stateEl: HTMLElement;
  scheduleEl: HTMLElement;
  verifyEl: HTMLElement;
  readableEl: HTMLElement;
  cleanupEl: HTMLElement;
  cancelEl: HTMLButtonElement;
  errorEl: HTMLElement;
}

interface StatRefs {
  enabledEl: HTMLElement;
  recentEl: HTMLElement;
  healthEl: HTMLElement;
}

export class SnapVaultSettingTab extends PluginSettingTab {
  private readonly liveCards = new Map<string, LiveCard>();
  private listener: (() => void) | undefined;
  private statsRefs: StatRefs | undefined;
  private expandedPlanId: string | null = null;

  constructor(app: App, private readonly plugin: SnapVaultPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("snapvault-settings");
    this.liveCards.clear();
    this.statsRefs = undefined;
    this.listener = () => this.refreshLive();
    this.plugin.uiChangeCallback = this.listener;

    const page = containerEl.createDiv({ cls: "snapvault-page" });
    this.renderHero(page);
    this.renderIncompleteWarning(page);
    // Plans are the primary workspace, so place them directly below the hero.
    this.renderPlansSection(page);
    this.renderStats(page);
    this.renderDisclaimer(page);
    this.renderInfoGrid(page);
    this.renderSponsorCard(page);

    const privacy = page.createDiv({ cls: "snapvault-privacy" });
    this.renderSettingHeading(privacy, "数据与凭据", "snapvault-privacy-heading");
    privacy.createEl("p", {
      text: "OSS 的 AccessKey ID 与 Secret 保存在本机 Obsidian SecretStorage，不写入插件 data.json、知识库或备份清单。恢复点是带校验值的开放格式；即使本地索引丢失，也能从目标端重建并恢复到新文件夹。",
    });
    privacy.createEl("p", {
      text: "SnapVault 没有遥测，也不会连接作者控制的服务器。只有测试连接时会写入并删除一个探测对象；备份仅写入你选择的目标，清理仅处理属于本插件且已过期的数据。删除计划不会删除目标上已经存在的备份。",
    });
    this.refreshLive();
    localizeDom(this.containerEl);
  }

  hide(): void {
    if (this.plugin.uiChangeCallback === this.listener) this.plugin.uiChangeCallback = undefined;
    this.liveCards.clear();
    this.statsRefs = undefined;
    this.expandedPlanId = null;
    super.hide();
  }

  /** Obsidian guidelines require Setting.setHeading() rather than raw HTML headings. */
  private renderSettingHeading(containerEl: HTMLElement, text: string, modifier: string): void {
    const heading = new Setting(containerEl).setName(text).setHeading();
    heading.settingEl.addClass("snapvault-setting-heading", modifier);
  }

  private renderHero(page: HTMLElement): void {
    const hero = page.createDiv({ cls: "snapvault-hero" });
    const brandRow = hero.createDiv({ cls: "snapvault-brand-row" });
    // Do not call this class "snapvault-logo": Obsidian gives a custom icon's
    // SVG that class too, which would apply the hero container styling (size,
    // tint, border) directly to the ribbon glyph and wash it out.
    const logo = brandRow.createDiv({ cls: "snapvault-brand-logo" });
    setIcon(logo, SNAPVAULT_ICON_ID);
    const brand = brandRow.createDiv({ cls: "snapvault-brand-copy" });
    const languagePicker = brandRow.createDiv({ cls: "snapvault-language-picker" });
    const languageLabel = languagePicker.createEl("label", {
      cls: "snapvault-language-label",
      text: tr("界面语言", "Language"),
    });
    languageLabel.htmlFor = "snapvault-language-select";
    const languageSelect = languagePicker.createEl("select", { cls: "dropdown snapvault-language-select" });
    languageSelect.id = "snapvault-language-select";
    languageSelect.createEl("option", { text: "简体中文", attr: { value: "zh" } });
    languageSelect.createEl("option", { text: "English", attr: { value: "en" } });
    languageSelect.value = this.plugin.settings.language;
    languageSelect.addEventListener("change", () => {
      const next = languageSelect.value === "en" ? "en" : "zh";
      // Close the native option popup before rebuilding the tab.
      languageSelect.blur();
      window.setTimeout(() => {
        void this.plugin.setLanguage(next).then(() => this.display());
      }, 0);
    });
    brand.createDiv({ cls: "snapvault-eyebrow", text: "OBSIDIAN BACKUP SUITE" });
    const titleRow = brand.createDiv({ cls: "snapvault-title-row" });
    this.renderSettingHeading(titleRow, "SnapVault", "snapvault-brand-heading");
    const version = (this.plugin.manifest as { version?: string } | undefined)?.version ?? "0.3.0";
    titleRow.createSpan({ cls: "snapvault-version", text: `v${version}` });
    hero.createEl("p", { cls: "snapvault-subtitle", text: "为你的第二大脑，守住每一个时间点。" });
    hero.createEl("p", {
      cls: "snapvault-hero-lead",
      text: "一款面向 Obsidian 库的定时备份插件，支持全量备份、增量备份，可自定义备份策略。备份目标支持本地目录、阿里云 OSS 等远程存储，同时支持自动清理过期备份，守护你的笔记文件，降低文件丢失风险。",
    });
    if (getUiLanguage() === "zh") {
      // Chinese mode shows the bilingual introduction. English mode already
      // translated the main lead above, so do not repeat the same paragraph.
      hero.createEl("p", {
        cls: "snapvault-hero-lead is-english",
        text: "A scheduled backup plugin for your Obsidian vault. It supports full backup and incremental backup with customizable backup rules. You can back up your vault to local folders, remote storage such as Alibaba Cloud OSS, and set automatic cleanup for outdated backups to protect your notes from data loss.",
      });
    }
    const chips = hero.createDiv({ cls: "snapvault-hero-chips" });
    for (const [icon, label] of [
      ["hard-drive", "本地目录"],
      ["cloud", "阿里云 OSS"],
      ["file-text", "Markdown 原文"],
      ["layers", "全量 + 增量"],
    ] as const) {
      const chip = chips.createSpan({ cls: "snapvault-hero-chip" });
      setIcon(chip.createSpan({ cls: "snapvault-hero-chip-icon" }), icon);
      chip.createSpan({ text: label });
    }
  }

  private renderStats(page: HTMLElement): void {
    const stats = page.createDiv({ cls: "snapvault-stats" });
    const tile = (icon: string, label: string): HTMLElement => {
      const item = stats.createDiv({ cls: "snapvault-stat" });
      const iconEl = item.createDiv({ cls: "snapvault-stat-icon" });
      setIcon(iconEl, icon);
      const body = item.createDiv({ cls: "snapvault-stat-body" });
      body.createDiv({ cls: "snapvault-stat-label", text: label });
      return body.createDiv({ cls: "snapvault-stat-value", text: "—" });
    };
    this.statsRefs = {
      enabledEl: tile("toggle-right", "启用的备份计划"),
      recentEl: tile("history", "最近一次成功备份"),
      healthEl: tile("activity", "运行状态"),
    };
  }

  private renderDisclaimer(page: HTMLElement): void {
    const disclaimer = page.createDiv({ cls: "snapvault-disclaimer" });
    const icon = disclaimer.createDiv({ cls: "snapvault-disclaimer-icon" });
    setIcon(icon, "triangle-alert");
    const copy = disclaimer.createDiv({ cls: "snapvault-disclaimer-copy" });
    this.renderSettingHeading(copy, "严正声明", "snapvault-disclaimer-heading");
    copy.createEl("p", {
      text: "SnapVault 并非 Obsidian 官方备份插件，与 Obsidian 官方不存在隶属、合作或背书关系。受 Obsidian、操作系统、插件或云服务版本差异影响，备份或恢复仍可能出现错误。使用者需要自行注意日常备份，并定期验证恢复，避免出现文件丢失。",
    });
  }

  private renderPlansSection(page: HTMLElement): void {
    const section = page.createDiv({ cls: "snapvault-plans-section" });
    const sectionHead = section.createDiv({ cls: "snapvault-section-head snapvault-plans-head" });
    const plansIcon = sectionHead.createDiv({ cls: "snapvault-plans-heading-icon" });
    setIcon(plansIcon, "archive-restore");
    const headingCopy = sectionHead.createDiv({ cls: "snapvault-plans-heading-copy" });
    const titleLine = headingCopy.createDiv({ cls: "snapvault-plans-title-line" });
    this.renderSettingHeading(titleLine, "备份计划", "snapvault-section-title");
    const planCount = this.plugin.settings.plans.length;
    titleLine.createSpan({
      cls: "snapvault-plans-count",
      text: tr(`${planCount} 个计划`, `${planCount} ${planCount === 1 ? "plan" : "plans"}`),
    });
    headingCopy.createEl("p", {
      cls: "snapvault-section-subtitle",
      text: "每个计划独立保存定时规则、保留策略、凭据和备份历史。卡片默认折叠，点击标题可展开完整详情与操作。",
    });
    const toolbar = sectionHead.createDiv({ cls: "snapvault-plan-toolbar" });
    // Native file input directly overlays the visible Import button. Electron
    // grants file-picker activation to this real user click; programmatically
    // clicking a detached/display:none input is ignored in Obsidian.
    const importControl = toolbar.createEl("label", {
      cls: "snapvault-btn is-secondary snapvault-plan-transfer-btn snapvault-import-control",
    });
    const importInput = importControl.createEl("input", {
      cls: "snapvault-transfer-file-input",
      attr: { "aria-label": tr("导入备份计划", "Import backup plans") },
    });
    importInput.type = "file";
    importInput.accept = ".json,application/json";
    importInput.addEventListener("change", () => void this.previewImportFile(importInput));
    setIcon(importControl.createSpan({ cls: "snapvault-btn-icon" }), "download");
    importControl.createSpan({ text: "导入" });
    const exportButton = toolbar.createEl("button", { cls: "snapvault-btn is-secondary snapvault-plan-transfer-btn" });
    setIcon(exportButton.createSpan({ cls: "snapvault-btn-icon" }), "upload");
    exportButton.createSpan({ text: "导出" });
    exportButton.addEventListener("click", () => new ExportPlansModal(this.app, this.plugin, this.plugin.settings.plans).open());
    const addButton = toolbar.createEl("button", { cls: "snapvault-btn is-primary is-add-plan" });
    const plus = addButton.createSpan({ cls: "snapvault-btn-icon" });
    setIcon(plus, "plus");
    addButton.createSpan({ text: "新建备份计划" });
    addButton.addEventListener("click", () => this.openEditor(undefined));

    if (this.plugin.settings.plans.length === 0) {
      const empty = section.createDiv({ cls: "snapvault-empty" });
      const emptyIcon = empty.createDiv({ cls: "snapvault-empty-icon" });
      setIcon(emptyIcon, "archive-restore");
      this.renderSettingHeading(empty, "开始保护你的知识库", "snapvault-empty-heading");
      empty.createEl("p", {
        text: "添加一个备份到的目标文件夹或阿里云 OSS Bucket，完成首次全量备份，再验证一次恢复。新设备也可以添加指向旧备份的目标，通过“从备份恢复”找回知识库。",
      });
      const primary = empty.createEl("button", { cls: "snapvault-btn is-primary is-add-plan", text: "创建第一个备份计划" });
      primary.addEventListener("click", () => this.openEditor(undefined));
      return;
    }
    const cards = section.createDiv({ cls: "snapvault-plan-list" });
    for (const plan of this.plugin.settings.plans) this.renderPlanCard(cards, plan);
  }

  private renderPlanCard(containerEl: HTMLElement, plan: BackupPlan): void {
    const expanded = this.expandedPlanId === plan.id;
    const card = containerEl.createDiv({ cls: `snapvault-card snapvault-plan-card${expanded ? " is-expanded" : ""}` });
    card.dataset.planId = plan.id;
    const detailsId = `snapvault-plan-details-${plan.id}`;
    const header = card.createDiv({
      cls: "snapvault-plan-header snapvault-plan-toggle",
      attr: {
        role: "button",
        tabindex: "0",
        "aria-expanded": String(expanded),
        "aria-controls": detailsId,
      },
    });
    const icon = header.createDiv({ cls: "snapvault-plan-icon" });
    setIcon(icon, plan.target.kind === "oss" ? "cloud" : "hard-drive");
    const identity = header.createDiv({ cls: "snapvault-plan-identity" });
    const titleRow = identity.createDiv({ cls: "snapvault-plan-title-row" });
    titleRow.createDiv({ cls: "snapvault-card-title", text: plan.name });
    const badge = titleRow.createDiv({ cls: "snapvault-badge" });
    identity.createDiv({ cls: "snapvault-target", text: targetLabel(plan.target) });
    const disclosure = header.createDiv({ cls: "snapvault-plan-disclosure" });
    disclosure.createSpan({ cls: "snapvault-plan-disclosure-label", text: tr(expanded ? "收起" : "详情", expanded ? "Collapse" : "Details") });
    const chevron = disclosure.createDiv({ cls: "snapvault-plan-chevron" });
    setIcon(chevron, expanded ? "chevron-up" : "chevron-down");
    const toggleCard = (): void => {
      this.setExpandedPlan(this.expandedPlanId === plan.id ? null : plan.id);
    };
    header.addEventListener("click", toggleCard);
    header.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggleCard();
      }
    });

    // Everything below the summary row is hidden until this card is expanded.
    const details = card.createDiv({ cls: "snapvault-plan-details" });
    details.id = detailsId;
    const chips = details.createDiv({ cls: "snapvault-chips" });
    for (const text of [
      scopeSummary(plan),
      scheduleSummary(plan),
      retentionSummary(plan),
      readableSummary(plan),
    ]) {
      chips.createSpan({ cls: "snapvault-chip", text });
    }

    const stateBox = details.createDiv({ cls: "snapvault-state-box" });
    const stateEl = stateBox.createDiv({ cls: "snapvault-state-line is-primary" });
    const scheduleEl = stateBox.createDiv({ cls: "snapvault-state-line is-secondary" });
    const verifyEl = stateBox.createDiv({ cls: "snapvault-state-line is-secondary" });
    const readableEl = stateBox.createDiv({ cls: "snapvault-state-line is-secondary" });
    const cleanupEl = stateBox.createDiv({ cls: "snapvault-state-line is-secondary" });
    const cancelEl = stateBox.createEl("button", {
      cls: "snapvault-btn is-danger-filled snapvault-card-cancel snapvault-is-hidden",
      text: tr("终止本次备份", "Stop backup"),
    });
    cancelEl.addEventListener("click", () => this.plugin.cancelActiveBackup());
    const errorEl = stateBox.createDiv({ cls: "snapvault-state-error" });

    const footer = details.createDiv({ cls: "snapvault-card-footer" });
    const actions = footer.createDiv({ cls: "snapvault-actions" });
    const manage = footer.createDiv({ cls: "snapvault-manage-actions" });
    const addAction = (
      parent: HTMLElement,
      text: string,
      handler: () => void,
      variant: "primary" | "secondary" | "ghost" | "danger",
    ): HTMLButtonElement => {
      const button = parent.createEl("button", { text, cls: `snapvault-btn is-${variant} snapvault-sensitive` });
      button.addEventListener("click", handler);
      return button;
    };
    addAction(actions, "立即备份…", () => this.openBackupNow(plan), "primary");
    addAction(actions, "验证恢复点", () => void this.startVerify(plan), "secondary");
    addAction(actions, "从备份恢复…", () => new RestoreModal(this.app, this.plugin, plan).open(), "secondary");
    addAction(manage, "编辑", () => this.openEditor(plan), "ghost");
    addAction(manage, plan.enabled ? "暂停" : "启用", () => void this.togglePlan(plan), "ghost");
    addAction(manage, "立即清理已过期备份", () => void this.confirmPurge(plan), "ghost");
    addAction(manage, "删除", () => this.confirmDelete(plan), "danger");

    this.liveCards.set(plan.id, { badge, stateEl, scheduleEl, verifyEl, readableEl, cleanupEl, cancelEl, errorEl });
  }

  /** Accordion behavior: keep one plan open at a time; closing all is allowed. */
  private setExpandedPlan(planId: string | null): void {
    this.expandedPlanId = planId;
    this.containerEl.querySelectorAll<HTMLElement>(".snapvault-plan-card").forEach((card) => {
      const expanded = card.dataset.planId === planId;
      card.toggleClass("is-expanded", expanded);
      const header = card.querySelector<HTMLElement>(".snapvault-plan-toggle");
      header?.setAttribute("aria-expanded", String(expanded));
      const label = card.querySelector<HTMLElement>(".snapvault-plan-disclosure-label");
      if (label) label.setText(tr(expanded ? "收起" : "详情", expanded ? "Collapse" : "Details"));
      const chevron = card.querySelector<HTMLElement>(".snapvault-plan-chevron");
      if (chevron) setIcon(chevron, expanded ? "chevron-up" : "chevron-down");
    });
  }

  private renderInfoGrid(page: HTMLElement): void {
    const grid = page.createDiv({ cls: "snapvault-info-grid" });
    const info = (icon: string, title: string, text: string): void => {
      const card = grid.createDiv({ cls: "snapvault-info-card" });
      const iconEl = card.createDiv({ cls: "snapvault-info-icon" });
      setIcon(iconEl, icon);
      this.renderSettingHeading(card, title, "snapvault-info-heading");
      card.createEl("p", { text });
    };
    info(
      "monitor",
      "运行范围",
      "仅桌面端。自动备份只在 Obsidian 打开且网络可达时运行；关闭应用、休眠或离线期间不会备份，下次打开后只补一次。",
    );
    info(
      "shield-alert",
      "隐私边界",
      "1.0 不提供端到端加密，备份以可读形式保存在本地目标或 OSS。请使用私有 Bucket 与最小权限 RAM 凭据；本插件无遥测。",
    );
    info(
      "folder-heart",
      "备份与恢复",
      "每个时间点都生成独立、完整的可读备份文件夹与校验恢复点。历史回滚通过“从备份恢复”完成，当前知识库不会被覆盖。",
    );
  }

  /** Read only the public, already-configured HTTPS funding endpoint from the manifest. */
  private getFundingUrl(): string | undefined {
    const raw = (this.plugin.manifest as unknown as { fundingUrl?: unknown }).fundingUrl;
    const candidates: string[] = [];
    if (typeof raw === "string") candidates.push(raw);
    else if (raw && typeof raw === "object") {
      candidates.push(...Object.values(raw as Record<string, unknown>).filter((value): value is string => typeof value === "string"));
    }
    return candidates.find((candidate) => {
      try {
        return new URL(candidate).protocol === "https:";
      } catch {
        return false;
      }
    });
  }

  /**
   * Optional main-page sponsor area. It exists only when manifest fundingUrl
   * is set and is a plain external link to the public support service—no QR
   * image, payment form, embedded frame, or payment data handling.
   */
  private renderSponsorCard(page: HTMLElement): void {
    const url = this.getFundingUrl();
    if (!url) return;
    const sponsor = page.createDiv({ cls: "snapvault-sponsor-card" });
    const icon = sponsor.createDiv({ cls: "snapvault-sponsor-icon" });
    setIcon(icon, "coffee");
    const copy = sponsor.createDiv({ cls: "snapvault-sponsor-copy" });
    this.renderSettingHeading(
      copy,
      tr("请作者喝一杯咖啡", "Buy the author a coffee"),
      "snapvault-sponsor-heading",
    );
    copy.createEl("p", {
      cls: "snapvault-sponsor-text",
      text: tr(
        "SnapVault 永久免费，所有备份、验证、恢复功能都不需要付费。如果它帮到了你，可以自愿前往爱发电请作者喝一杯咖啡，作为对持续维护的鼓励。",
        "SnapVault is free for everyone. If it helps you, you may optionally visit Afdian to buy the author a coffee and encourage continued maintenance.",
      ),
    });
    const actions = sponsor.createDiv({ cls: "snapvault-sponsor-actions" });
    const link = actions.createEl("a", {
      cls: "snapvault-btn is-sponsor",
      href: url,
      text: tr("前往爱发电支持", "Support on Afdian"),
    });
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
    actions.createDiv({
      cls: "snapvault-sponsor-note",
      text: tr("完全自愿 · 不解锁功能 · 不经过插件付款", "Voluntary · no features unlocked · no payment inside the plugin"),
    });
  }

  private renderIncompleteWarning(page: HTMLElement): void {
    const affected = this.plugin.settings.plans.filter((plan) => this.plugin.localState.plans[plan.id]?.lastIncompleteAt);
    if (affected.length === 0) return;
    const banner = page.createDiv({ cls: "snapvault-incomplete-banner" });
    const icon = banner.createDiv({ cls: "snapvault-incomplete-icon" });
    setIcon(icon, "circle-alert");
    const copy = banner.createDiv({ cls: "snapvault-incomplete-copy" });
    this.renderSettingHeading(copy, "上次备份不完整", "snapvault-incomplete-heading");
    copy.createEl("p", {
      text: tr(
        "上次备份没有完成，本次备份并不完整。请尽快重新进行一次备份。已有成功恢复点仍然有效。",
        "The previous backup did not finish and is incomplete. Please run another backup soon. Previously successful recovery points remain valid.",
      ),
    });
    const details = affected.map((plan) => {
      const runtime = this.plugin.localState.plans[plan.id];
      const mode = runtime?.lastIncompleteMode === "full" ? tr("全量", "full") : tr("增量", "incremental");
      const reason = runtime?.lastIncompleteReason === "user-cancelled"
        ? tr("用户终止并已回滚本次数据", "cancelled by user; this run's data was rolled back")
        : runtime?.lastIncompleteReason === "interrupted"
          ? tr("Obsidian 在备份中退出或被中断", "Obsidian exited or was interrupted")
          : tr("备份失败，未提交完整恢复点", "the attempt failed before completing");
      return `${plan.name}（${mode} · ${formatDateTime(runtime?.lastIncompleteAt)} · ${reason}）`;
    });
    copy.createEl("p", { cls: "snapvault-incomplete-details", text: details.join("；") });
  }

  private openEditor(plan: BackupPlan | undefined): void {
    new PlanModal(this.app, this.plugin, plan, () => {
      this.display();
    }).open();
  }

  private openBackupNow(plan: BackupPlan): void {
    if (this.plugin.isBusy()) {
      new Notice(tr("SnapVault：已有任务正在运行，请稍后再试。", "SnapVault: Another task is already running. Please try again later."));
      return;
    }
    new BackupNowModal(this.app, this.plugin, plan, () => this.display()).open();
  }

  private updateStats(active: import("../main").ActiveTask | null): void {
    if (!this.statsRefs) return;
    const plans = this.plugin.settings.plans;
    const enabled = plans.filter((plan) => plan.enabled).length;
    this.statsRefs.enabledEl.setText(`${enabled} / ${plans.length}`);
    let newest = 0;
    let issueCount = 0;
    let protectedCount = 0;
    for (const plan of plans) {
      const runtime = this.plugin.localState.plans[plan.id];
      const success = runtime?.lastSuccessAt ? Date.parse(runtime.lastSuccessAt) : Number.NaN;
      if (Number.isFinite(success) && success > newest) newest = success;
      if (success) protectedCount += 1;
      if (plan.enabled && (runtime?.lastError || runtime?.lastReadableError || runtime?.lastCleanupError)) issueCount += 1;
    }
    this.statsRefs.recentEl.setText(newest > 0 ? formatDateTime(new Date(newest)) : "尚未备份");
    this.statsRefs.healthEl.removeClass("is-ok", "is-warning", "is-error", "is-active");
    if (active) {
      this.statsRefs.healthEl.setText("任务进行中");
      this.statsRefs.healthEl.addClass("is-active");
    } else if (plans.length === 0) {
      this.statsRefs.healthEl.setText("等待配置");
      this.statsRefs.healthEl.addClass("is-warning");
    } else if (issueCount > 0) {
      this.statsRefs.healthEl.setText(tr(`${issueCount} 项需要处理`, `${issueCount} ${issueCount === 1 ? "issue needs" : "issues need"} attention`));
      this.statsRefs.healthEl.addClass("is-error");
    } else if (protectedCount > 0) {
      this.statsRefs.healthEl.setText("运行良好");
      this.statsRefs.healthEl.addClass("is-ok");
    } else {
      this.statsRefs.healthEl.setText("等待首次备份");
      this.statsRefs.healthEl.addClass("is-warning");
    }
  }

  private refreshLive(): void {
    const active = this.plugin.activeTask;
    this.containerEl
      .querySelectorAll<HTMLButtonElement>("button.snapvault-sensitive")
      .forEach((button) => {
        button.disabled = active !== null;
      });
    this.updateStats(active);
    for (const plan of this.plugin.settings.plans) {
      const refs = this.liveCards.get(plan.id);
      if (!refs) continue;
      const runtime = this.plugin.localState.plans[plan.id];
      const status = statusView(plan, runtime, active);
      refs.badge.className = `snapvault-badge is-${status.tone}`;
      refs.badge.setText(status.label);
      refs.stateEl.setText(runtimeLine(plan, runtime));
      const scheduleText = scheduleDetail(plan, runtime);
      refs.scheduleEl.setText(scheduleText);
      refs.verifyEl.setText(verificationLine(runtime));
      refs.cleanupEl.setText(cleanupLine(runtime));
      const canCancel =
        active?.planId === plan.id &&
        active.kind === "backup" &&
        !active.cancelling &&
        ["preparing", "scanning", "uploading"].includes(active.phase);
      refs.cancelEl.toggleClass("snapvault-is-hidden", !canCancel);
      if (canCancel) {
        refs.cancelEl.disabled = false;
        refs.cancelEl.setText(tr("终止本次备份", "Stop backup"));
      }
      else if (active?.planId === plan.id && active.kind === "backup" && active.cancelling) {
        refs.cancelEl.toggleClass("snapvault-is-hidden", false);
        refs.cancelEl.disabled = true;
        refs.cancelEl.setText(tr("正在终止…", "Stopping…"));
      }
      if (plan.readableBackups === "off") {
        refs.readableEl.setText(tr("可读备份文件夹：已关闭（仍保留可校验恢复点）", "Readable backup folders: off (checksummed recovery points are still kept)"));
      } else if (runtime?.lastReadableEmpty) {
        refs.readableEl.setText(
          tr(
            "最新备份没有可写入可读文件夹的新增或修改文件，未创建新的文件夹。",
            "The latest backup had no added or modified files eligible for a readable folder, so no new folder was created.",
          ),
        );
      } else if (runtime?.lastReadableFolder) {
        refs.readableEl.setText(
          tr(
            `最新可读备份：${runtime.lastReadableFolder}（${runtime.lastReadableFiles ?? "—"} 个文件）`,
            `Latest readable backup: ${runtime.lastReadableFolder} (${runtime.lastReadableFiles ?? "—"} files)`,
          ),
        );
      } else {
        refs.readableEl.setText(tr("可读备份文件夹：将在下一次成功备份后生成", "Readable backup folders will be generated after the next successful backup"));
      }
      const errorParts: string[] = [];
      if (runtime?.lastError) {
        const prefix = runtime.lastErrorCode === "ABORTED" ? "" : tr("上次错误：", "Last error: ");
        errorParts.push(`${prefix}${runtime.lastError}`);
      }
      if (runtime?.lastCleanupError) errorParts.push(tr(`上次清理失败：${runtime.lastCleanupError}`, `Last cleanup failed: ${runtime.lastCleanupError}`));
      if (runtime?.lastReadableError) errorParts.push(tr(`可读备份文件夹生成失败：${runtime.lastReadableError}`, `Readable backup folder generation failed: ${runtime.lastReadableError}`));
      refs.errorEl.setText(errorParts.join("\n"));
      refs.errorEl.toggleClass("snapvault-is-hidden", errorParts.length === 0);
      if (active?.planId === plan.id) {
        refs.stateEl.setText(activeDescription(active));
        refs.scheduleEl.setText(tr("任务运行时请保持 Obsidian 打开；中断不会破坏已有恢复点。", "Keep Obsidian open while a task runs; interruption never damages existing recovery points."));
      }
    }
    localizeDom(this.containerEl);
  }

  private async startVerify(plan: BackupPlan): Promise<void> {
    if (this.plugin.isBusy()) {
      new Notice(tr("SnapVault：已有任务正在运行，请稍后再试。", "SnapVault: Another task is already running. Please try again later."));
      return;
    }
    const pending = this.plugin.verifyLatest(plan.id);
    this.refreshLive();
    await pending;
    this.display();
  }

  private async togglePlan(plan: BackupPlan): Promise<void> {
    try {
      await this.plugin.setPlanEnabled(plan.id, !plan.enabled);
    } catch (error) {
      new Notice(`SnapVault: ${localizeText(describeError(error))}`, 10000);
    }
    this.display();
  }

  private confirmDelete(plan: BackupPlan): void {
    new ConfirmModal(this.app, {
      title: tr("删除备份计划", "Delete backup plan"),
      message: tr(
        `将删除计划“${plan.name}”的设置和本机运行记录，并清除该计划保存在本机的 OSS 凭据。\n目标上已经存在的备份（包括可读的 Markdown 备份文件夹）不会被删除，之后仍可通过“从备份恢复”找回；但本机不再自动备份这个计划。\n如果只是暂时不想备份，请选择“暂停”。`,
        `This deletes the settings and local runtime history of “${plan.name}” and clears its locally stored OSS credentials.\nExisting backups at the target (including readable Markdown folders) are not deleted and can still be recovered with Restore from backup. This computer will stop backing up this plan automatically.\nTo stop only temporarily, choose Pause.`,
      ),
      confirmLabel: tr("删除计划", "Delete plan"),
      danger: true,
      onConfirm: async () => {
        await this.plugin.deletePlan(plan.id);
        new Notice(tr(`SnapVault：已删除计划“${plan.name}”，目标上的备份仍然保留。`, `SnapVault: Plan “${plan.name}” was deleted; backups at the target were kept.`));
        this.display();
      },
    }).open();
  }

  private async previewImportFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 2_000_000) {
        throw new SnapVaultError("INVALID_PLAN", "导入文件过大，不像是 SnapVault 备份计划导出文件。");
      }
      const serialized = await file.text();
      const parsed = parsePlanExport(serialized, this.plugin.settings.plans.map((plan) => plan.id));
      new ImportPlansModal(this.app, this.plugin, file.name, parsed.plans, parsed.credentials, () => this.display()).open();
    } catch (error) {
      new Notice(`SnapVault: ${localizeText(describeError(error))}`, 10000);
    } finally {
      // Keep the native input mounted for native picker activation, but clear
      // its value so choosing the same exported file again still fires change.
      input.value = "";
    }
  }

  private async confirmPurge(plan: BackupPlan): Promise<void> {
    if (this.plugin.isBusy()) {
      new Notice(tr("SnapVault：已有任务正在运行，请稍后再试。", "SnapVault: Another task is already running. Please try again later."));
      return;
    }
    let expiredCount: number;
    let protectedCount: number;
    try {
      const snapshots = await this.plugin.createRepository(plan).getAllSnapshots();
      const selection = selectExpiredSnapshots(snapshots, new Date(), plan.retention);
      expiredCount = selection.expired.length;
      protectedCount = selection.retained.length;
    } catch (error) {
      new Notice(`SnapVault: ${localizeText(describeError(error))}`, 10000);
      return;
    }
    new ConfirmModal(this.app, {
      title: tr("立即清理已过期备份", "Clean up expired backups now"),
      message: tr(
        `将立即清理“${plan.name}”中已经过期、且不受“至少保留恢复点数”保护的恢复点，并跳过回收区与 GC 的宽限期。\n\n本次检查结果：可清理 ${expiredCount} 个已过期恢复点；受保留策略保护 ${protectedCount} 个恢复点。\n\n• 过期恢复点会从列表和可读备份文件夹移除。\n• 仅属于这些过期恢复点的隐藏数据对象会立即永久删除，之后无法再恢复。\n• 仍被保留恢复点引用的共享对象不会删除；未过期或被最少保留数保护的恢复点不会删除。\n• 如果目标开启云厂商对象存储的版本控制，旧对象版本仍需按其规则处理。\n\n只有确认不再需要这些过期版本时才继续。常规备份不需要执行此操作。`,
        `Immediately purge recovery points for “${plan.name}” that are already expired and not protected by “minimum recovery points”, bypassing both the trash and GC grace periods.\n\nChecked now: ${expiredCount} expired ${expiredCount === 1 ? "recovery point" : "recovery points"} eligible for cleanup; ${protectedCount} ${protectedCount === 1 ? "recovery point is" : "recovery points are"} protected by retention.\n\n• Expired recovery points are removed from the list and readable backup folders.\n• Hidden objects used only by those expired points are permanently deleted now and cannot be restored.\n• Shared objects still referenced by retained recovery points are kept; retained, non-expired points are never deleted.\n• With object-storage bucket versioning, older object versions remain subject to that provider's rules.\n\nContinue only if you are sure these expired versions are no longer needed. Normal backups never require this action.`,
      ),
      confirmLabel: tr("永久删除已过期备份", "Permanently delete expired backups"),
      danger: true,
      onConfirm: async () => {
        await this.plugin.purgeExpiredNow(plan.id);
        this.display();
      },
    }).open();
  }
}
