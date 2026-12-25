import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("settings hero logo isolation and collapsible plan cards", () => {
  it("keeps hero container styles off Obsidian's custom ribbon SVG class", async () => {
    const ui = await fs.readFile(path.join(root, "src", "ui", "settings-tab.ts"), "utf8");
    const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
    expect(ui).toContain('brandRow.createDiv({ cls: "snapvault-brand-logo" })');
    expect(ui).not.toContain('createDiv({ cls: "snapvault-logo" })');
    expect(css).toMatch(/\.snapvault-brand-logo\s*\{/);
    expect(css).toMatch(/\.snapvault-brand-logo svg\s*\{[^}]*width:\s*36px/s);
    // Obsidian adds class="snapvault-logo" to the custom SVG itself; no CSS
    // rule may target that class directly or it resizes/tints the ribbon glyph.
    expect(css).not.toMatch(/\.snapvault-logo(?:\s|,|\{)/);
  });

  it("renders plan detail bodies collapsed by default and expands one card on click or keyboard activation", async () => {
    const ui = await fs.readFile(path.join(root, "src", "ui", "settings-tab.ts"), "utf8");
    const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
    expect(ui).toContain("private expandedPlanId: string | null = null");
    expect(ui).toContain('cls: `snapvault-card snapvault-plan-card${expanded ? " is-expanded" : ""}`');
    expect(ui).toContain('cls: "snapvault-plan-header snapvault-plan-toggle"');
    expect(ui).toContain('"aria-expanded": String(expanded)');
    expect(ui).toContain("const details = card.createDiv({ cls: \"snapvault-plan-details\" })");
    expect(ui).toContain("const chips = details.createDiv({ cls: \"snapvault-chips\" })");
    expect(ui).toContain("const stateBox = details.createDiv({ cls: \"snapvault-state-box\" })");
    expect(ui).toContain("const footer = details.createDiv({ cls: \"snapvault-card-footer\" })");
    expect(ui).toContain("event.key === \"Enter\" || event.key === \" \"");
    expect(ui).toContain("this.setExpandedPlan(this.expandedPlanId === plan.id ? null : plan.id)");
    expect(ui).toContain("this.containerEl.querySelectorAll<HTMLElement>(\".snapvault-plan-card\")");
    expect(css).toMatch(/\.snapvault-plan-details\s*\{[^}]*display:\s*none/s);
    expect(css).toMatch(/\.snapvault-plan-card\.is-expanded \.snapvault-plan-details\s*\{[^}]*display:\s*block/s);
    expect(css).toMatch(/\.snapvault-card\s*\{[^}]*padding:\s*0/s);
    expect(css).toMatch(/\.snapvault-plan-header\s*\{[^}]*align-items:\s*center/s);
    expect(css).toContain("border-left: 4px solid var(--sv-accent)");
    expect(css).toMatch(/\.snapvault-plans-section\s*\{[^}]*radial-gradient/s);
    expect(ui).toContain('const section = page.createDiv({ cls: "snapvault-plans-section" })');
    expect(ui).toContain('cls: "snapvault-plans-count"');
    expect(ui).toContain('cls: "snapvault-plans-heading-icon"');
    // Plans are the primary workspace directly under the hero, before stats/disclaimer.
    const order = ["this.renderHero(page)", "this.renderPlansSection(page)", "this.renderStats(page)", "this.renderDisclaimer(page)"]
      .map((call) => ui.indexOf(call));
    expect(order.every((position) => position >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // 1.0.1 homepage is neutral and theme-aware, no dark-green surface or dots.
    expect(css).toContain("color-mix(in srgb, var(--background-primary) 95%, #93c5fd)");
    expect(css).not.toContain("#173d3c");
    expect(css).not.toContain(".snapvault-hero::after");
    expect(css).toContain(".snapvault-btn.is-primary.is-add-plan");
    expect(css).toContain("background: linear-gradient(135deg, #2563eb, #1d4ed8)");
    expect(ui).toContain('cls: "snapvault-btn is-primary is-add-plan", text: "创建第一个备份计划"');
  });

  it("uses Obsidian CSS helpers and Setting.setHeading for automated-review compliance", async () => {
    const settingsUi = await fs.readFile(path.join(root, "src", "ui", "settings-tab.ts"), "utf8");
    const overlay = await fs.readFile(path.join(root, "src", "ui", "progress-overlay.ts"), "utf8");
    const planUi = await fs.readFile(path.join(root, "src", "ui", "plan-modal.ts"), "utf8");
    const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
    const main = await fs.readFile(path.join(root, "src", "main.ts"), "utf8");
    const source = await fs.readFile(path.join(root, "src", "core", "source.ts"), "utf8");
    const restore = await fs.readFile(path.join(root, "src", "core", "restore.ts"), "utf8");

    // no-static-styles-assignment and prefer-create-el rules
    for (const ui of [settingsUi, overlay, planUi]) {
      expect(ui).not.toMatch(/\.style\./);
    }
    expect(overlay).not.toMatch(/document\.createElement\s*\(/);
    expect(overlay).toContain("this.fillEl.setCssStyles({ width:");
    expect(overlay).toContain("this.root.toggleClass(\"is-visible\", true)");

    // Settings headings must go through Setting.setName(...).setHeading().
    expect(settingsUi).not.toMatch(/createEl\("h[1-6]"/);
    expect(settingsUi).toContain("new Setting(containerEl).setName(text).setHeading()");
    expect((settingsUi.match(/this\.renderSettingHeading\(/g) ?? []).length).toBe(8);
    expect(css).not.toContain("!important");
    expect(css).toContain(".snapvault-settings .snapvault-setting-heading.setting-item");
    expect(css).toContain(".snapvault-progress-overlay.is-visible");
    expect(css).toContain(".snapvault-form-subgroup.is-collapsed");
    expect(css).toContain(".snapvault-form-group.is-collapsed");

    // Popout-safe timers and regex without raw control-character range.
    expect(main).toContain("window.setTimeout(callback, delayMs)");
    expect(source).toContain("window.setTimeout(resolve, delay)");
    expect(restore).toContain("hasControlCharacter(segment)");
    expect(restore).not.toMatch(/\\u001f|\\x1f/);
  });

  it("shows a compliant sponsor area only from manifest fundingUrl and keeps language controls on one line", async () => {
    const ui = await fs.readFile(path.join(root, "src", "ui", "settings-tab.ts"), "utf8");
    const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
    expect(ui).toContain("this.renderSponsorCard(page)");
    expect(ui).toContain("const url = this.getFundingUrl()");
    expect(ui).toContain("new URL(candidate).protocol === \"https:\"");
    expect(ui).toContain('tr("请作者喝一杯咖啡", "Buy the author a coffee")');
    expect(ui).toContain("href: url");
    expect(ui).toContain('link.setAttribute("target", "_blank")');
    expect(ui).toContain('link.setAttribute("rel", "noopener noreferrer")');
    expect(ui).toContain('tr("前往爱发电支持", "Support on Afdian")');
    expect(ui).toContain('tr("界面语言", "Language")');
    expect(ui).not.toMatch(/renderSponsorCard[\s\S]*?createEl\("img"/);
    expect(css).toContain(".snapvault-sponsor-card");
    expect(css).toContain(".snapvault-btn.is-sponsor");
    expect(css).toMatch(/\.snapvault-language-picker\s*\{[^}]*flex:\s*0 0 auto/s);
    expect(css).toMatch(/\.snapvault-language-picker\s*\{[^}]*white-space:\s*nowrap/s);
    expect(css).toMatch(/\.snapvault-language-picker select\.snapvault-language-select\s*\{[^}]*min-width:\s*112px/s);
  });

  it("surfaces import/export controls and the two-stage retention status with an explicit purge action", async () => {
    const ui = await fs.readFile(path.join(root, "src", "ui", "settings-tab.ts"), "utf8");
    const modal = await fs.readFile(path.join(root, "src", "ui", "plan-transfer-modal.ts"), "utf8");
    const transfer = await fs.readFile(path.join(root, "src", "core", "plan-transfer.ts"), "utf8");
    const main = await fs.readFile(path.join(root, "src", "main.ts"), "utf8");
    const planModal = await fs.readFile(path.join(root, "src", "ui", "plan-modal.ts"), "utf8");
    const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
    expect(ui).toContain('cls: "snapvault-btn is-secondary snapvault-plan-transfer-btn snapvault-import-control"');
    expect(ui).toContain('toolbar.createEl("label"');
    expect(ui).toContain('importControl.createSpan({ text: "导入" })');
    expect(ui).toContain('importInput.type = "file"');
    expect(ui).toContain('importInput.addEventListener("change", () => void this.previewImportFile(importInput))');
    expect(ui).not.toContain('input.click()');
    expect(ui).toContain('text: "导出"');
    expect(ui).toContain("new ExportPlansModal(this.app, this.plugin, this.plugin.settings.plans).open()");
    expect(ui).toContain("new ImportPlansModal(this.app, this.plugin, file.name, parsed.plans, parsed.credentials");
    expect(ui).toContain('addAction(manage, "立即清理已过期备份", () => void this.confirmPurge(plan), "ghost")');
    expect(ui).toContain("expiredCount = selection.expired.length");
    expect(ui).toContain("protectedCount = selection.retained.length");
    expect(ui).toContain("refs.cleanupEl.setText(cleanupLine(runtime))");
    expect(modal).toContain("No OSS AccessKey ID, AccessKey Secret or security token is included by default");
    expect(modal).toContain("OSS credentials are not in the file");
    expect(modal).toContain("private includeSecrets = false");
    expect(modal).toContain("secretCheckbox.checked = false");
    expect(modal).toContain("includeSecrets: this.includeSecrets");
    expect(modal).toContain("getCredential: (planId) => this.plugin.getOssCredential(planId)");
    expect(modal).toContain("includeSecrets: this.includeSecrets,");
    expect(modal).toContain("Also export OSS access credentials (sensitive, off by default)");
    expect(modal).toContain("this.selected = new Set(plans.map((plan) => plan.id))");
    expect(modal).toContain('text: tr("全选", "Select all")');
    expect(modal).toContain("await this.plugin.importPlanConfigurations(selected, this.credentials)");
    expect(modal).toContain("URL.createObjectURL(new Blob([content]");
    expect(modal).toContain("Imported plans start paused and never auto-run.");
    expect(transfer).toContain("includesSecrets: includeSecrets");
    expect(transfer).toContain("const includeSecrets = options.includeSecrets === true");
    expect(transfer).toContain("if (includeSecrets && plan.target.kind === \"oss\")");
    expect(transfer).toContain("enabled: false");
    expect(transfer).not.toContain("this.secrets");
    expect(main).toContain("applyRetention(repository, new Date(), plan.retention, { purgeAll: true })");
    expect(main).toContain("this.settings.plans.push(...imported)");
    expect(main).toContain("if (credential) credentialCopies.push({ planId: plan.id, credential })");
    expect(main).toContain("for (const item of credentialCopies) this.secrets.setOssCredential(item.planId, item.credential)");
    expect(planModal).toContain("snapvault-retention-hint");
    // Legacy Aliyun plans default provider to "aliyun"; option values must use that same id.
    expect(planModal).toContain('.addOption("aliyun", "阿里云 OSS")');
    expect(planModal).toContain('.setValue(this.state.kind === "oss" ? this.state.provider : "local")');
    expect(planModal).not.toContain('.addOption("oss", "阿里云 OSS")');
    expect(planModal).toContain("7 天回收宽限和 7 天 GC 宽限");
    const overlay = await fs.readFile(path.join(root, "src", "ui", "progress-overlay.ts"), "utf8");
    expect(overlay).toContain("private completionShown = false");
    expect(overlay).toContain("this.completionShown = true");
    expect(overlay).toContain("&& !this.completionShown");
    expect(css).toContain(".snapvault-plan-toolbar");
    expect(css).toMatch(/\.snapvault-transfer-file-input\s*\{[^}]*position:\s*absolute/s);
    expect(css).toMatch(/\.snapvault-transfer-file-input\s*\{[^}]*opacity:\s*0/s);
    expect(css).toContain(".snapvault-transfer-list");
    expect(css).toContain(".snapvault-transfer-sensitive");
    expect(css).toMatch(/\.snapvault-progress-cancel\s*\{[^}]*pointer-events:\s*auto/s);
    expect(css).toContain(".snapvault-transfer-kind.is-secret-included");
    expect(css).toContain(".snapvault-retention-hint");
  });
});
