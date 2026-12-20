import { afterEach, describe, expect, it } from "vitest";
import { normalizeLoadedSettings } from "../src/core/settings";
import { localizeText, setUiLanguage, tr } from "../src/i18n";

describe("Chinese/English interface localization", () => {
  afterEach(() => setUiLanguage("zh"));

  it("switches inline and dictionary text between Chinese and English", () => {
    expect(tr("保存", "Save")).toBe("保存");
    setUiLanguage("en");
    expect(tr("保存", "Save")).toBe("Save");
    expect(localizeText("删除备份计划")).toBe("Delete backup plan");
    expect(localizeText(" 新建备份计划 ")).toBe(" New backup plan ");
  });

  it("includes an English version of the important disclaimer", () => {
    setUiLanguage("en");
    const disclaimer = localizeText(
      "SnapVault 并非 Obsidian 官方备份插件，与 Obsidian 官方不存在隶属、合作或背书关系。受 Obsidian、操作系统、插件或云服务版本差异影响，备份或恢复仍可能出现错误。使用者需要自行注意日常备份，并定期验证恢复，避免出现文件丢失。",
    );
    expect(disclaimer).toContain("SnapVault is not an official Obsidian backup plugin");
    expect(disclaimer).toContain("not affiliated with, endorsed by, or partnered with Obsidian");
    expect(disclaimer).toContain("verify restores regularly");
    expect(disclaimer).not.toContain("官方备份插件");
  });

  it("persists the selected UI language and falls back to Chinese for unknown values", () => {
    expect(normalizeLoadedSettings({ version: 1, plans: [], language: "en" }).language).toBe("en");
    expect(normalizeLoadedSettings({ version: 1, plans: [], language: "zh" }).language).toBe("zh");
    expect(normalizeLoadedSettings({ version: 1, plans: [], language: "fr" }).language).toBe("zh");
    expect(normalizeLoadedSettings(null).language).toBe("zh");
  });
});
