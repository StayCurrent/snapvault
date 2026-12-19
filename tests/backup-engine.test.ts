import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BackupEngine } from "../src/core/backup-engine";
import { BackupRepository, snapshotsPrefix } from "../src/core/repository";
import { restoreSnapshot } from "../src/core/restore";
import { verifySnapshotDeep } from "../src/core/verification";
import { LocalTarget } from "../src/targets/local-target";
import type { PutOptions, StorageTarget, StoredObjectInfo } from "../src/targets/target";
import { binaryBytes, exists, listFilesRecursive, makeTempDir, readText, removeTempDir, writeFiles } from "./helpers";

const SET_ID = "vs-0123456789abcdef01234567";

describe("backup engine with a local target", () => {
  let root: string;
  let vault: string;
  let targetRoot: string;
  let target: LocalTarget;

  beforeEach(async () => {
    root = await makeTempDir("snapvault-engine");
    vault = path.join(root, "my-vault");
    targetRoot = path.join(root, "backup-target");
    await writeFiles(vault, {
      "Note A.md": "A1",
      "folder/Note B.md": "B1",
      "attachments/pic.bin": binaryBytes(4096, 7),
      ".obsidian/app.json": '{"safe":true}',
      ".obsidian/plugins/demo/data.json": '{"token":"MUST_NOT_BACKUP"}',
      ".obsidian/workspace.json": '{"layout":"ephemeral"}',
      ".obsidian/cache/blob": "cache",
      ".trash/deleted.md": "trash",
      ".git/config": "git",
      "Thumbs.db": "junk",
    });
    await fs.mkdir(path.join(vault, "empty-folder"), { recursive: true });
    target = new LocalTarget(targetRoot);
    await target.testConnection();
  });

  afterEach(async () => {
    await removeTempDir(root);
  });

  function engine(clock: { now: Date }, targetOverride: StorageTarget = target, profile: "notes" | "notes-and-settings" = "notes"): BackupEngine {
    return new BackupEngine({
      target: targetOverride,
      backupSetId: SET_ID,
      vaultRoot: vault,
      profile,
      deviceId: "device-test",
      deviceName: "Test Device",
      now: () => clock.now,
    });
  }

  it("creates a full snapshot, then a complete incremental manifest, and restores either point", async () => {
    const clock = { now: new Date("2026-12-19T08:00:00.000Z") };
    const repo = new BackupRepository(target, SET_ID, () => clock.now);
    const first = await engine(clock).run("incremental");
    expect(first.manifest.mode).toBe("full");
    expect(first.manifest.previousSnapshotId).toBeUndefined();
    expect(first.manifest.files.map((file) => file.path)).toEqual([
      "Note A.md",
      "attachments/pic.bin",
      "folder/Note B.md",
    ]);
    expect(first.manifest.directories).toContain("empty-folder");
    expect(first.manifest.totalBytes).toBe(2 + 4096 + 2);
    expect(first.manifest.stats).toMatchObject({ added: 3, modified: 0, deleted: 0, unchanged: 0 });
    expect(first.runStats.uploadedObjects).toBe(3);
    expect((await repo.listObjects()).length).toBe(3);
    expect(await repo.listSnapshotIds()).toEqual([first.manifest.id]);

    await writeFiles(vault, {
      "Note A.md": "A2 changed",
      "new/Note C.md": "C1 new",
    });
    await fs.rm(path.join(vault, "folder", "Note B.md"));
    await fs.mkdir(path.join(vault, "assets"), { recursive: true });
    await fs.rename(path.join(vault, "attachments", "pic.bin"), path.join(vault, "assets", "moved.bin"));
    await fs.rm(path.join(vault, "attachments"), { recursive: true });
    clock.now = new Date("2026-12-19T08:30:00.000Z");

    const second = await engine(clock).run("incremental");
    expect(second.manifest.mode).toBe("incremental");
    expect(second.manifest.previousSnapshotId).toBe(first.manifest.id);
    expect(second.manifest.files.map((file) => file.path)).toEqual([
      "Note A.md",
      "assets/moved.bin",
      "new/Note C.md",
    ]);
    expect(second.manifest.stats).toMatchObject({ added: 2, modified: 1, deleted: 2, unchanged: 0 });
    expect(second.manifest.directories).toContain("empty-folder");
    // The moved attachment and the empty folder were not re-uploaded.
    expect(second.runStats.uploadedObjects).toBe(2);
    expect((await repo.listObjects()).length).toBe(5);

    const third = await engine(clock).run("incremental");
    expect(third.manifest.mode).toBe("incremental");
    expect(third.runStats.uploadedObjects).toBe(0);
    expect(third.manifest.stats).toMatchObject({ added: 0, modified: 0, deleted: 0, unchanged: 3 });

    const latest = await repo.getLatestSnapshot();
    expect(latest?.id).toBe(third.manifest.id);
    expect(await verifySnapshotDeep(repo, latest!)).toMatchObject({
      ok: true,
      checkedObjects: 3,
      checkedFiles: 3,
      missingObjects: [],
      corruptObjects: [],
    });

    const latestRestore = path.join(root, "restored-latest");
    const restoredLatest = await restoreSnapshot(repo, latest!, { destinationDir: latestRestore });
    expect(restoredLatest.restoredFiles).toBe(3);
    expect(restoredLatest.restoredBytes).toBe(Buffer.byteLength("A2 changed") + Buffer.byteLength("C1 new") + 4096);
    expect(await listFilesRecursive(latestRestore)).toEqual(["Note A.md", "assets/moved.bin", "new/Note C.md"]);
    expect(await readText(latestRestore, "Note A.md")).toBe("A2 changed");
    expect(await readText(latestRestore, "new/Note C.md")).toBe("C1 new");
    expect(await exists(path.join(latestRestore, "empty-folder"))).toBe(true);
    expect(await exists(path.join(latestRestore, ".obsidian"))).toBe(false);
    expect(await exists(path.join(latestRestore, ".trash"))).toBe(false);
    expect(await exists(path.join(latestRestore, "Thumbs.db"))).toBe(false);

    const firstRestore = path.join(root, "restored-first");
    await restoreSnapshot(repo, first.manifest, { destinationDir: firstRestore });
    expect(await readText(firstRestore, "Note A.md")).toBe("A1");
    expect(await readText(firstRestore, "folder/Note B.md")).toBe("B1");
    expect(await exists(path.join(firstRestore, "assets"))).toBe(false);
  });

  it("supports partial restore only when explicitly asked, without touching existing folders", async () => {
    const clock = { now: new Date("2026-12-19T08:00:00.000Z") };
    const first = await engine(clock).run("full");
    const repo = new BackupRepository(target, SET_ID);

    const partial = path.join(root, "restore-one-note");
    const result = await restoreSnapshot(repo, first.manifest, {
      destinationDir: partial,
      selectedPaths: ["folder"],
    });
    expect(result.restoredFiles).toBe(1);
    expect(result.skippedFiles).toBe(2);
    expect(await listFilesRecursive(partial)).toEqual(["folder/Note B.md"]);

    const occupied = path.join(root, "occupied");
    await writeFiles(occupied, { "keep.md": "do not overwrite" });
    await expect(restoreSnapshot(repo, first.manifest, { destinationDir: occupied })).rejects.toThrow(/不是空文件夹/);
    expect(await readText(occupied, "keep.md")).toBe("do not overwrite");

    const emptyExisting = path.join(root, "empty-existing");
    await fs.mkdir(emptyExisting);
    await restoreSnapshot(repo, first.manifest, { destinationDir: emptyExisting, selectedPaths: ["Note A.md"] });
    expect(await listFilesRecursive(emptyExisting)).toEqual(["Note A.md"]);
  });

  it("respects the broader profile: includes safe Obsidian config and excludes credentials and caches", async () => {
    const clock = { now: new Date("2026-12-19T08:00:00.000Z") };
    await writeFiles(vault, {
      ".obsidian/plugins/demo/main.js": "console.log('other plugin config is restorable');",
      ".obsidian/plugins/snapvault-backup/main.js": "console.log('do not back up SnapVault itself');",
      ".obsidian/plugins/snapvault/main.js": "console.log('legacy install folder also excluded');",
    });
    const run = await engine(clock, target, "notes-and-settings").run("full");
    const paths = run.manifest.files.map((file) => file.path);
    expect(paths).toContain(".obsidian/app.json");
    expect(paths).toContain(".obsidian/plugins/demo/main.js");
    expect(paths).not.toContain(".obsidian/plugins/snapvault-backup/main.js");
    expect(paths).not.toContain(".obsidian/plugins/snapvault/main.js");
    expect(paths).not.toContain(".obsidian/plugins/demo/data.json");
    expect(paths).not.toContain(".obsidian/workspace.json");
    expect(paths).not.toContain(".obsidian/cache/blob");
    expect(paths).not.toContain(".trash/deleted.md");
    expect(paths).not.toContain(".git/config");
    expect(paths).not.toContain("Thumbs.db");
    expect(JSON.stringify(run.manifest)).not.toContain("MUST_NOT_BACKUP");
  });

  it("detects corrupt/missing objects, repairs them on full backup, and never publishes a bad restore", async () => {
    const clock = { now: new Date("2026-12-19T08:00:00.000Z") };
    const first = await engine(clock).run("full");
    const repo = new BackupRepository(target, SET_ID);
    const noteHash = first.manifest.files.find((file) => file.path === "Note A.md")!.hash;
    const objectPath = path.join(targetRoot, ...repo.objectKey(noteHash).split("/"));
    await fs.writeFile(objectPath, "BROKEN");

    const verification = await verifySnapshotDeep(repo, first.manifest);
    expect(verification.ok).toBe(false);
    expect(verification.corruptObjects).toEqual([noteHash]);

    const badDestination = path.join(root, "should-not-exist");
    await expect(
      restoreSnapshot(repo, first.manifest, { destinationDir: badDestination }),
    ).rejects.toThrow(/校验失败|损坏/);
    expect(await exists(badDestination)).toBe(false);
    expect((await fs.readdir(root)).some((name) => name.includes("snapvault-restore"))).toBe(false);
  });

  it("repairs a missing or wrong-sized object during a full backup", async () => {
    const clock = { now: new Date("2026-12-19T08:00:00.000Z") };
    const first = await engine(clock).run("full");
    const repo = new BackupRepository(target, SET_ID);
    const noteHash = first.manifest.files.find((file) => file.path === "Note A.md")!.hash;
    await fs.writeFile(path.join(targetRoot, ...repo.objectKey(noteHash).split("/")), "BROKEN");
    await target.delete(repo.objectKey(first.manifest.files.find((file) => file.path === "folder/Note B.md")!.hash));

    const repairProgress: string[] = [];
    clock.now = new Date("2026-12-19T09:00:00.000Z");
    const full = await new BackupEngine({
      target,
      backupSetId: SET_ID,
      vaultRoot: vault,
      profile: "notes",
      deviceId: "device-test",
      deviceName: "Test Device",
      now: () => clock.now,
      onProgress: (progress) => repairProgress.push(progress.phase),
    }).run("full");
    expect(full.manifest.mode).toBe("full");
    expect(full.runStats.uploadedObjects).toBe(2);
    expect(full.manifest.stats).toMatchObject({ unchanged: 3 });
    expect(repairProgress).toContain("sealing");
    expect((await verifySnapshotDeep(repo, full.manifest)).ok).toBe(true);
  });
});

class InjectingTarget implements StorageTarget {
  readonly kind = "local" as const;
  readonly description: string;
  private readonly inner: StorageTarget;
  failOnSnapshotWrite = false;
  failOnObjectHash: string | undefined;

  constructor(inner: StorageTarget) {
    this.inner = inner;
    this.description = inner.description;
  }

  testConnection(): Promise<void> {
    return this.inner.testConnection();
  }

  async put(key: string, data: Uint8Array, options?: PutOptions): Promise<void> {
    if (this.failOnSnapshotWrite && key.startsWith(snapshotsPrefix(SET_ID))) {
      throw new Error("simulated manifest write failure");
    }
    if (this.failOnObjectHash && key.endsWith(`/${this.failOnObjectHash}`)) {
      throw new Error("simulated object upload failure");
    }
    return this.inner.put(key, data, options);
  }

  get(key: string): Promise<Uint8Array> {
    return this.inner.get(key);
  }

  head(key: string): Promise<StoredObjectInfo | null> {
    return this.inner.head(key);
  }

  putIfAbsent(key: string, data: Uint8Array): Promise<boolean> {
    if (this.failOnSnapshotWrite && key.startsWith(snapshotsPrefix(SET_ID))) {
      return Promise.reject(new Error("simulated manifest write failure"));
    }
    return this.inner.putIfAbsent(key, data);
  }

  list(prefix: string): Promise<StoredObjectInfo[]> {
    return this.inner.list(prefix);
  }

  listDirs(prefix: string): Promise<string[]> {
    return this.inner.listDirs(prefix);
  }

  delete(key: string): Promise<void> {
    return this.inner.delete(key);
  }

  deletePrefix(prefix: string): Promise<number> {
    return this.inner.deletePrefix(prefix);
  }
}

describe("failure atomicity", () => {
  let root: string;
  let vault: string;
  let target: LocalTarget;
  let injected: InjectingTarget;

  beforeEach(async () => {
    root = await makeTempDir("snapvault-failure");
    vault = path.join(root, "vault");
    target = new LocalTarget(path.join(root, "target"));
    injected = new InjectingTarget(target);
    await writeFiles(vault, { "a.md": "original", "b.md": "second" });
  });

  afterEach(async () => {
    await removeTempDir(root);
  });

  function makeEngine(now: Date, storage: StorageTarget = injected): BackupEngine {
    return new BackupEngine({
      target: storage,
      backupSetId: SET_ID,
      vaultRoot: vault,
      profile: "notes",
      deviceId: "device-test",
      deviceName: "Test Device",
      now: () => now,
    });
  }

  it("leaves the previous successful snapshot untouched when manifest commit fails", async () => {
    const original = await makeEngine(new Date("2026-12-19T08:00:00.000Z")).run("full");
    await fs.writeFile(path.join(vault, "c.md"), "new note");

    injected.failOnSnapshotWrite = true;
    await expect(makeEngine(new Date("2026-12-19T08:30:00.000Z")).run("incremental")).rejects.toThrow(
      /simulated manifest write failure/,
    );
    const repo = new BackupRepository(target, SET_ID);
    expect(await repo.listSnapshotIds()).toEqual([original.manifest.id]);
    expect((await repo.getLatestSnapshot())?.id).toBe(original.manifest.id);

    // The new object was uploaded before the failed commit. A retry reuses it and commits.
    injected.failOnSnapshotWrite = false;
    const retry = await makeEngine(new Date("2026-12-19T08:31:00.000Z")).run("incremental");
    expect(retry.manifest.files.map((file) => file.path)).toEqual(["a.md", "b.md", "c.md"]);
    expect(retry.runStats.uploadedObjects).toBe(0);
    expect((await repo.listSnapshotIds()).length).toBe(2);
  });

  it("records no successful snapshot when an object upload fails", async () => {
    const original = await makeEngine(new Date("2026-12-19T08:00:00.000Z")).run("full");
    await fs.writeFile(path.join(vault, "new.md"), "brand new bytes");
    const newHash = (await import("../src/core/codec")).sha256Hex(new TextEncoder().encode("brand new bytes"));
    injected.failOnObjectHash = newHash;
    await expect(makeEngine(new Date("2026-12-19T08:30:00.000Z")).run("incremental")).rejects.toThrow(
      /simulated object upload failure/,
    );
    injected.failOnObjectHash = undefined;
    const repo = new BackupRepository(target, SET_ID);
    expect(await repo.listSnapshotIds()).toEqual([original.manifest.id]);
    const restored = path.join(root, "restore-original");
    await restoreSnapshot(repo, original.manifest, { destinationDir: restored });
    expect(await listFilesRecursive(restored)).toEqual(["a.md", "b.md"]);
  });
});
