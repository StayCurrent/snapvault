import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SNAPVAULT_ICON_ID, SNAPVAULT_ICON_SVG } from "../src/ui/logo";
import { exists } from "./helpers";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("SnapVault identity and community-marketplace compliance", () => {
  it("uses a short single-line manifest description and only the approved external sponsorship link", async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(root, "manifest.json"), "utf8")) as Record<string, unknown>;
    expect(manifest.name).toBe("SnapVault Backup");
    expect(manifest.id).toBe("snapvault-backup");
    expect(manifest.isDesktopOnly).toBe(true);
    expect(manifest.version).toBe("1.2.0");
    expect(manifest.author).toBe("StayCurrent");
    expect(manifest.authorUrl).toBe("https://github.com/StayCurrent");
    expect(typeof manifest.description).toBe("string");
    const description = manifest.description as string;
    expect(description.length).toBeLessThanOrEqual(250);
    expect(description.length).toBeGreaterThan(20);
    expect(description.endsWith(".")).toBe(true);
    expect(description).not.toContain("\n");
    expect(description).toMatch(/^[\x20-\x7E]+$/);
    expect(description).toMatch(/Back up|backup/i);
    expect(description).toMatch(/local folders/i);
    expect(description).toMatch(/OSS/);
    // Obsidian's lint rule forbids the redundant word "Obsidian" in the manifest description.
    expect(description).not.toMatch(/obsidian/i);
    expect(manifest.fundingUrl).toBe("https://afdian.com/a/staycurrent");
    const fundingYml = await fs.readFile(path.join(root, ".github", "FUNDING.yml"), "utf8");
    expect(fundingYml).toContain('custom: ["https://afdian.com/a/staycurrent"]');

    const readme = await fs.readFile(path.join(root, "README.md"), "utf8");
    // Full bilingual descriptions remain in README; only manifest has the 250-char limit.
    expect(readme).toContain("一款面向 Obsidian 库的定时备份插件，支持全量备份、增量备份，可自定义备份策略。");
    expect(readme).toContain("A scheduled backup plugin for your Obsidian vault. It supports full backup and incremental backup with customizable backup rules.");
    expect(readme).toContain("远程OSS目录");

    const settingsUi = await fs.readFile(path.join(root, "src", "ui", "settings-tab.ts"), "utf8");
    const i18n = await fs.readFile(path.join(root, "src", "i18n.ts"), "utf8");
    const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
    expect(settingsUi).not.toMatch(/DONATION_QR|微信支付|donate-wechat|收款码/i);
    // The optional main-page sponsor card reads manifest fundingUrl and opens a plain external link.
    expect(settingsUi).toContain("getFundingUrl()");
    expect(settingsUi).not.toContain("https://afdian.com/a/staycurrent");
    expect(settingsUi).not.toMatch(/createEl\("img"|innerHTML|srcdoc/);
    expect(i18n).not.toMatch(/请作者喝|微信支付|微信扫一扫|WeChat Pay|donation QR/i);
    expect(css).not.toMatch(/snapvault-donate/);
    expect(await exists(path.join(root, "src", "ui", "donation-asset.ts"))).toBe(false);
    expect(await exists(path.join(root, "assets", "donate-wechat.png"))).toBe(false);
    expect(settingsUi).not.toMatch(/https?:\/\/[^\s"']*(wechat|weixin|wxpay)/i);

    const packageJson = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8")) as Record<string, unknown>;
    expect(packageJson.name).toBe("snapvault-backup");
    expect(packageJson.version).toBe("1.2.0");
    expect(packageJson.author).toBe("StayCurrent");
    expect(packageJson.funding).toBe("https://afdian.com/a/staycurrent");
    expect(packageJson.license).toBe("MIT");
    expect(packageJson.keywords).toEqual(expect.arrayContaining(["备份", "全量", "自定义", "本地目录", "远程OSS目录"]));
    expect(JSON.stringify(packageJson)).not.toMatch(/price|paywall|licenseKey/i);
  });

  it("defines an upward-arrow shield brand logo and registers its themed mark on the Obsidian ribbon", async () => {
    expect(SNAPVAULT_ICON_ID).toBe("snapvault-logo");
    expect(SNAPVAULT_ICON_SVG).toContain("fill=\"currentColor\"");
    expect(SNAPVAULT_ICON_SVG).toContain("fill-rule=\"evenodd\"");
    expect(SNAPVAULT_ICON_SVG).toContain("M50 33.5 L68 51.5");
    expect(SNAPVAULT_ICON_SVG).not.toContain("stroke=");
    expect(SNAPVAULT_ICON_SVG).not.toContain("<svg");

    const main = await fs.readFile(path.join(root, "src", "main.ts"), "utf8");
    const settingsUi = await fs.readFile(path.join(root, "src", "ui", "settings-tab.ts"), "utf8");
    expect(main).toContain("addIcon(SNAPVAULT_ICON_ID, SNAPVAULT_ICON_SVG)");
    expect(main).toContain("this.addRibbonIcon(SNAPVAULT_ICON_ID");
    expect(main).toContain("this.openSnapVaultSettings()");
    expect(settingsUi).toContain("setIcon(logo, SNAPVAULT_ICON_ID)");
    const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
    expect(css).toMatch(/\.snapvault-language-select option\s*\{[^}]*color:\s*#102a2e/s);
    expect(css).toMatch(/\.snapvault-language-select option\s*\{[^}]*background-color:\s*#ffffff/s);

    const svg = await fs.readFile(path.join(root, "assets", "snapvault-logo.svg"), "utf8");
    expect(svg).toContain('viewBox="0 0 512 512"');
    expect(svg).toContain('id="arrow"');
    expect(svg).toContain('stroke="#d5fff8"');
    expect(svg).toContain("M256 316 V190");
    const readme = await fs.readFile(path.join(root, "README.md"), "utf8");
    expect(readme).toContain("assets/snapvault-logo.png");

    for (const [file, dimension] of [
      ["snapvault-logo-512.png", 512],
      ["snapvault-logo-1024.png", 1024],
    ] as const) {
      const png = await fs.readFile(path.join(root, "assets", file));
      expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(png.readUInt32BE(16)).toBe(dimension);
      expect(png.readUInt32BE(20)).toBe(dimension);
      // RGBA PNG: the tile has transparent rounded corners.
      expect(png[25]).toBe(6);
    }
  });
});
