import { describe, expect, it } from "vitest";
import { stableStringify } from "../src/core/codec";
import {
  formatDateYmd,
  isBackupFolderName,
  makeBackupFolderName,
  makeManifest,
  makeSnapshotId,
  manifestChecksum,
  parseManifest,
  snapshotIdMode,
  snapshotIdTime,
} from "../src/core/format";
import type { SnapshotManifest } from "../src/core/types";
import { validateVaultRelativePath } from "../src/core/path-utils";

function baseManifest(): SnapshotManifest {
  const now = new Date("2026-12-19T07:59:59.123Z");
  const id = makeSnapshotId(now, "full");
  return makeManifest(
    {
      format: "snapvault-snapshot",
      version: 1,
      id,
      backupSetId: "vs-0123456789abcdef01234567",
      mode: "full",
      createdAt: now.toISOString(),
      backupFolderName: makeBackupFolderName(now, "full"),
      deviceId: "device-test",
      deviceName: "Test PC",
      profile: "notes",
      files: [],
      directories: ["笔记", "附件/空目录"],
      totalBytes: 3,
      warnings: [],
      stats: { added: 0, modified: 0, deleted: 0, unchanged: 0 },
    },
    [
      { path: "笔记/b.md", type: "file", hash: "b".repeat(64), size: 2, mtimeMs: 2 },
      { path: "笔记/a.md", type: "file", hash: "a".repeat(64), size: 1, mtimeMs: 1 },
    ],
  );
}

describe("snapshot manifest format", () => {
  it("round-trips a checksummed manifest and sorts file paths deterministically", () => {
    const manifest = baseManifest();
    expect(manifest.files.map((file) => file.path)).toEqual(["笔记/a.md", "笔记/b.md"]);
    expect(parseManifest(JSON.stringify(manifest))).toEqual(manifest);
    expect(manifestChecksum(manifest)).toBe(manifest.checksum);
  });

  it("detects changed content, checksum, or statistics", () => {
    const manifest = baseManifest();
    const changed = structuredClone(manifest);
    changed.files[0]!.size = 999;
    changed.totalBytes += 998;
    expect(() => parseManifest(JSON.stringify(changed))).toThrow(/校验失败|总大小/);

    const badChecksum = { ...manifest, checksum: "0".repeat(64) };
    expect(() => parseManifest(JSON.stringify(badChecksum))).toThrow(/校验失败/);
  });

  it("rejects path traversal, duplicate files, and file/directory collisions", () => {
    expect(() => validateVaultRelativePath("../outside.md")).toThrow(/不安全的相对路径/);
    expect(() => validateVaultRelativePath("a/../../outside.md")).toThrow(/不安全的相对路径/);
    expect(() => validateVaultRelativePath("/absolute.md")).toThrow();
    expect(() => validateVaultRelativePath("a\\b.md")).toThrow();

    const manifest = baseManifest();
    const duplicate = structuredClone(manifest);
    duplicate.files.push({ ...duplicate.files[0]! });
    delete (duplicate as Partial<SnapshotManifest>).checksum;
    (duplicate as SnapshotManifest).checksum = manifestChecksum(duplicate);
    expect(() => parseManifest(JSON.stringify(duplicate))).toThrow(/重复路径/);

    const collision = structuredClone(manifest);
    collision.directories.push("笔记/a.md");
    delete (collision as Partial<SnapshotManifest>).checksum;
    (collision as SnapshotManifest).checksum = manifestChecksum(collision);
    expect(() => parseManifest(JSON.stringify(collision))).toThrow(/冲突/);

    const nestedDirectory = structuredClone(manifest);
    nestedDirectory.directories.push("笔记/a.md/child");
    delete (nestedDirectory as Partial<SnapshotManifest>).checksum;
    (nestedDirectory as SnapshotManifest).checksum = manifestChecksum(nestedDirectory);
    expect(() => parseManifest(JSON.stringify(nestedDirectory))).toThrow(/目录位于文件路径之下/);
  });

  it("encodes timestamp and mode in sortable snapshot IDs", () => {
    const now = new Date("2026-12-19T07:59:59.123Z");
    const full = makeSnapshotId(now, "full");
    const incremental = makeSnapshotId(now, "incremental");
    expect(snapshotIdMode(full)).toBe("full");
    expect(snapshotIdMode(incremental)).toBe("incremental");
    expect(snapshotIdTime(full)?.toISOString()).toBe(now.toISOString());
    expect(full < incremental).toBe(true);
    const local = new Date(2026, 11, 19, 17, 28, 20, 123);
    expect(formatDateYmd(local)).toBe("20261219");
    expect(makeBackupFolderName(local, "full")).toBe("20261219172820123_全量");
    expect(makeBackupFolderName(local, "incremental")).toBe("20261219172820123_增量");
  });

  it("canonical JSON is independent of object key insertion order", () => {
    expect(stableStringify({ b: 1, a: { z: 2, y: [3, { d: 4, c: 5 }] } })).toBe(
      '{"a":{"y":[3,{"c":5,"d":4}],"z":2},"b":1}',
    );
  });

  it("accepts checksummed legacy readable-folder names for old recovery points while rejecting unsafe names", () => {
    expect(isBackupFolderName("20261219172820123_全量")).toBe(true);
    expect(isBackupFolderName("2026-12-19_20-25-46.900_全量")).toBe(true);
    expect(isBackupFolderName("2026-12-19_20-25-46.900_增量")).toBe(true);
    expect(isBackupFolderName("../outside")).toBe(false);
    expect(isBackupFolderName("2026-12-19_20-25-46.900_全量/../../outside")).toBe(false);

    const legacy = structuredClone(baseManifest());
    legacy.backupFolderName = "2026-12-19_20-25-46.900_全量";
    delete (legacy as Partial<SnapshotManifest>).checksum;
    (legacy as SnapshotManifest).checksum = manifestChecksum(legacy);
    const parsed = parseManifest(JSON.stringify(legacy));
    expect(parsed.backupFolderName).toBe("2026-12-19_20-25-46.900_全量");
    expect(parsed.id).toBe(legacy.id);

    const wrongType = structuredClone(legacy);
    wrongType.mode = "incremental";
    delete (wrongType as Partial<SnapshotManifest>).checksum;
    (wrongType as SnapshotManifest).checksum = manifestChecksum(wrongType);
    expect(() => parseManifest(JSON.stringify(wrongType))).toThrow(/文件夹类型与备份类型不一致/);
  });
});
