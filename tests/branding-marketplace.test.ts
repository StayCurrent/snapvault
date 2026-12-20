import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { exists } from "./helpers";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("SnapVault identity and community-marketplace compliance", () => {
  it("uses a short single-line manifest description and ships no in-app donation or funding solicitation", async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(root, "manifest.json"), "utf8")) as Record<string, unknown>;
    expect(manifest.name).toBe("SnapVault");
    expect(manifest.id).toBe("snapvault-backup");
    expect(manifest.isDesktopOnly).toBe(true);
    expect(manifest.version).toBe("0.6.3");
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
    expect(manifest.fundingUrl).toBeUndefined();

    const readme = await fs.readFile(path.join(root, "README.md"), "utf8");
    // Full bilingual descriptions remain in README; only manifest has the 250-char limit.
    expect(readme).toContain("一款面向 Obsidian 库的定时备份插件，支持全量备份、增量备份，可自定义备份策略。");
    expect(readme).toContain("A scheduled backup plugin for your Obsidian vault. It supports full backup and incremental backup with customizable backup rules.");
    expect(readme).toContain("远程OSS目录");

    const settingsUi = await fs.readFile(path.join(root, "src", "ui", "settings-tab.ts"), "utf8");
    const i18n = await fs.readFile(path.join(root, "src", "i18n.ts"), "utf8");
    const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
    expect(settingsUi).not.toMatch(/DONATION_QR|请作者喝|微信支付|donate-wechat|fundingUrl/i);
    expect(i18n).not.toMatch(/请作者喝|微信支付|微信扫一扫|WeChat Pay|donation QR/i);
    expect(css).not.toMatch(/snapvault-donate/);
    expect(await exists(path.join(root, "src", "ui", "donation-asset.ts"))).toBe(false);
    expect(await exists(path.join(root, "assets", "donate-wechat.png"))).toBe(false);
    expect(settingsUi).not.toMatch(/https?:\/\/[^\s"']*(wechat|weixin|wxpay)/i);

    const packageJson = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8")) as Record<string, unknown>;
    expect(packageJson.name).toBe("snapvault-backup");
    expect(packageJson.license).toBe("MIT");
    expect(packageJson.keywords).toEqual(expect.arrayContaining(["备份", "全量", "自定义", "本地目录", "远程OSS目录"]));
    expect(JSON.stringify(packageJson)).not.toMatch(/price|paywall|licenseKey/i);
  });
});
