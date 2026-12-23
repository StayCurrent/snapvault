import { describe, expect, it } from "vitest";
import { isMountedNetworkPath } from "../src/core/path-utils";

describe("mounted NAS path support", () => {
  it("recognizes Windows UNC shares and POSIX UNC-style mount paths without treating ordinary paths as shares", () => {
    expect(isMountedNetworkPath("\\\\NAS\\Obsidian\\SnapVault")).toBe(true);
    expect(isMountedNetworkPath("//nas.local/share/backups")).toBe(true);
    expect(isMountedNetworkPath("/mnt/nas/backups")).toBe(false);
    expect(isMountedNetworkPath("D:\\Backups\\Vault")).toBe(false);
    expect(isMountedNetworkPath("relative\\share")).toBe(false);
    expect(isMountedNetworkPath("\\\\server-only")).toBe(false);
  });
});
