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
    // Calmer deep-green hero palette: one restrained gradient, no decorative dots.
    expect(css).toContain("#173d3c 0%, #1b4c47 55%, #1d5750 100%");
    expect(css).not.toContain(".snapvault-hero::after");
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
    expect((settingsUi.match(/this\.renderSettingHeading\(/g) ?? []).length).toBe(6);
    expect(css).not.toContain("!important");
    expect(css).toContain(".snapvault-settings .snapvault-setting-heading.setting-item");
    expect(css).toContain(".snapvault-progress-overlay.is-visible");
    expect(css).toContain(".snapvault-form-subgroup.is-collapsed");

    // Popout-safe timers and regex without raw control-character range.
    expect(main).toContain("window.setTimeout(callback, delayMs)");
    expect(source).toContain("window.setTimeout(resolve, delay)");
    expect(restore).toContain("hasControlCharacter(segment)");
    expect(restore).not.toMatch(/\\u001f|\\x1f/);
  });
});
