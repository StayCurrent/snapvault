import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BackupEngine } from "../src/core/backup-engine";
import { BackupRepository, snapshotKey, snapshotsPrefix, trashSnapshotKey } from "../src/core/repository";
import { applyRetention, previewRetention, selectExpiredSnapshots } from "../src/core/retention";
import type { RetentionConfig, SnapshotManifest } from "../src/core/types";
import { LocalTarget } from "../src/targets/local-target";
import { exists, makeTempDir, removeTempDir, writeFiles } from "./helpers";

const SET_ID = "vs-abcdef0123456789abcdef01";
const DAY = 24 * 60 * 60 * 1000;

describe("retention and garbage collection", () => {
  let root: string;
  let vault: string;
  let targetRoot: string;
  let target: LocalTarget;
  let base: Date;
  let clock: { now: Date };

  beforeEach(async () => {
    root = await makeTempDir("snapvault-retention");
    vault = path.join(root, "vault");
    targetRoot = path.join(root, "target");
    target = new LocalTarget(targetRoot);
    await target.testConnection();
    await writeFiles(vault, { "keep.md": "shared content" });
    base = new Date();
    clock = { now: base };
  });

  afterEach(async () => {
    await removeTempDir(root);
  });

  async function snapshot(label: string, millisecondsFromBase: number): Promise<SnapshotManifest> {
    clock.now = new Date(base.getTime() + millisecondsFromBase);
    await writeFiles(vault, { "journal.md": `version ${label} ${"x".repeat(label.length)}` });
    return (await new BackupEngine({
      target,
      backupSetId: SET_ID,
      vaultRoot: vault,
      profile: "notes",
      deviceId: "device-test",
      deviceName: "Test Device",
      now: () => clock.now,
    }).run("full")).manifest;
  }

  function hashOf(manifest: SnapshotManifest, relativePath: string): string {
    return manifest.files.find((file) => file.path === relativePath)!.hash;
  }

  it("always protects the newest minimum number of snapshots even when they are older than the cutoff", () => {
    const now = new Date("2026-12-31T00:00:00.000Z");
    const snapshots = [10, 9, 8, 1, 0].map((offset) => ({
      id: `s-${offset}`,
      createdAt: new Date(now.getTime() - offset * DAY).toISOString(),
    })) as SnapshotManifest[];
    const policy: RetentionConfig = { days: 2, minPoints: 2, graceDays: 7 };
    const result = selectExpiredSnapshots(snapshots, now, policy);
    expect(result.retained.map((snapshot) => snapshot.id)).toEqual(["s-0", "s-1"]);
    expect(result.expired.map((snapshot) => snapshot.id)).toEqual(["s-8", "s-9", "s-10"]);
  });

  it("moves expired manifests to trash first, protects shared objects, and deletes only after grace", async () => {
    const day0 = await snapshot("zero", 0);
    const day1 = await snapshot("one", DAY);
    const day2 = await snapshot("two", 2 * DAY);
    const day3 = await snapshot("three", 3 * DAY);
    const repo = new BackupRepository(target, SET_ID);
    const sharedHash = hashOf(day3, "keep.md");
    const day0Hash = hashOf(day0, "journal.md");
    const day1Hash = hashOf(day1, "journal.md");
    const day2Hash = hashOf(day2, "journal.md");
    const day3Hash = hashOf(day3, "journal.md");
    expect(new Set([day0Hash, day1Hash, day2Hash, day3Hash]).size).toBe(4);

    const policy: RetentionConfig = { days: 2, minPoints: 2, graceDays: 7 };
    const atDay3 = new Date(base.getTime() + 3 * DAY);
    const preview = await previewRetention(repo, atDay3, policy);
    expect(preview.removedSnapshotIds).toEqual([]);
    expect(preview.retainedSnapshotIds).toEqual([day3.id, day2.id, day1.id]);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(day0Hash).split("/")))).toBe(true);

    const first = await applyRetention(repo, atDay3, policy);
    expect(first.removedSnapshotIds).toEqual([day0.id]);
    expect(first.retainedSnapshotIds).toEqual([day3.id, day2.id, day1.id]);
    expect(first.deletedObjectHashes).toEqual([]);
    expect(first.pendingTrashSnapshots).toBe(1);
    expect(first.pendingGcBytes).toBe(0);
    expect(first.purgedTrashSnapshots).toBe(0);
    expect(await repo.listSnapshotIds()).toEqual([day3.id, day2.id, day1.id]);
    expect(await exists(path.join(targetRoot, ...snapshotKey(SET_ID, day0.id).split("/")))).toBe(false);
    expect(await exists(path.join(targetRoot, ...trashSnapshotKey(SET_ID, day0.id).split("/")))).toBe(true);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(day0Hash).split("/")))).toBe(true);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(sharedHash).split("/")))).toBe(true);
    // New snapshot is still directly restorable from the retained timeline.
    expect((await repo.getSnapshot(day3.id)).files.length).toBe(2);

    // Eleven days later the first trash entry is old enough to leave trash. Its
    // unique object is only tombstoned now, then gets a full grace period of its own.
    const atDay14 = new Date(base.getTime() + 14 * DAY);
    const second = await applyRetention(repo, atDay14, policy);
    expect(second.removedSnapshotIds).toEqual([day1.id]);
    expect(await exists(path.join(targetRoot, ...trashSnapshotKey(SET_ID, day0.id).split("/")))).toBe(false);
    expect(await exists(path.join(targetRoot, ...trashSnapshotKey(SET_ID, day1.id).split("/")))).toBe(true);
    expect(second.pendingGcHashes).toContain(day0Hash);
    expect(second.deletedObjectHashes).toEqual([]);
    expect(second.pendingTrashSnapshots).toBe(1);
    expect(second.pendingGcBytes).toBe(Buffer.byteLength(`version zero ${"x".repeat("zero".length)}`));
    expect(second.purgedTrashSnapshots).toBe(1);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(day0Hash).split("/")))).toBe(true);
    const marker = await repo.readGcMarker(day0Hash);
    expect(marker?.markedAt).toBe(atDay14.toISOString());

    const atDay22 = new Date(base.getTime() + 22 * DAY);
    const third = await applyRetention(repo, atDay22, policy);
    expect(third.deletedObjectHashes).toContain(day0Hash);
    expect(third.freedBytes).toBe(Buffer.byteLength(`version zero ${"x".repeat("zero".length)}`));
    expect(third.pendingTrashSnapshots).toBe(0);
    expect(third.purgedTrashSnapshots).toBe(1);
    expect(third.pendingGcHashes).toContain(day1Hash);
    expect(third.pendingGcBytes).toBe(Buffer.byteLength(`version one ${"x".repeat("one".length)}`));
    expect(await exists(path.join(targetRoot, ...repo.objectKey(day0Hash).split("/")))).toBe(false);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(day1Hash).split("/")))).toBe(true);
    expect(await repo.readGcMarker(day0Hash)).toBeNull();
    expect(await exists(path.join(targetRoot, ...repo.objectKey(day2Hash).split("/")))).toBe(true);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(day3Hash).split("/")))).toBe(true);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(sharedHash).split("/")))).toBe(true);
    expect(third.removedSnapshotIds).toEqual([]);
    expect(await repo.listSnapshotIds()).toEqual([day3.id, day2.id]);
  });

  it("removes orphaned objects from failed uploads only after the grace period", async () => {
    const run = await snapshot("one", 0);
    const repo = new BackupRepository(target, SET_ID);
    const orphan = "f".repeat(64);
    const orphanBytes = new TextEncoder().encode("unreferenced upload");
    await target.put(repo.objectKey(orphan), orphanBytes);
    const now = new Date(base.getTime() + 8 * DAY);
    const policy: RetentionConfig = { days: 30, minPoints: 3, graceDays: 7 };

    const marked = await applyRetention(repo, now, policy);
    expect(marked.pendingGcHashes).toContain(orphan);
    expect(marked.pendingGcBytes).toBe(orphanBytes.byteLength);
    expect(marked.pendingTrashSnapshots).toBe(0);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(orphan).split("/")))).toBe(true);
    expect((await repo.readGcMarker(orphan))?.markedAt).toBe(now.toISOString());

    const deleted = await applyRetention(repo, new Date(now.getTime() + 7 * DAY), policy);
    expect(deleted.deletedObjectHashes).toContain(orphan);
    expect(deleted.freedBytes).toBe(orphanBytes.byteLength);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(orphan).split("/")))).toBe(false);
    expect((await repo.listSnapshotIds())).toEqual([run.id]);
    expect(await repo.readGcMarker(hashOf(run, "keep.md"))).toBeNull();
  });

  it("explicit purgeAll skips both grace periods only for expired data while keeping retained and shared objects", async () => {
    const day0 = await snapshot("zero", 0);
    const day1 = await snapshot("one", DAY);
    const day2 = await snapshot("two", 2 * DAY);
    const repo = new BackupRepository(target, SET_ID);
    const sharedHash = hashOf(day2, "keep.md");
    const day0Hash = hashOf(day0, "journal.md");
    const day1Hash = hashOf(day1, "journal.md");
    const day2Hash = hashOf(day2, "journal.md");
    const orphan = "e".repeat(64);
    await target.put(repo.objectKey(orphan), new TextEncoder().encode("orphan from interrupted upload"));
    const atDay2 = new Date(base.getTime() + 2 * DAY);

    const purged = await applyRetention(repo, atDay2, { days: 1, minPoints: 1, graceDays: 7 }, { purgeAll: true });
    expect(purged.removedSnapshotIds).toEqual([day0.id]);
    expect(purged.deletedObjectHashes).toEqual(expect.arrayContaining([day0Hash, orphan]));
    expect(purged.deletedObjectHashes).not.toContain(day1Hash);
    expect(purged.deletedObjectHashes).not.toContain(day2Hash);
    expect(purged.deletedObjectHashes).not.toContain(sharedHash);
    expect(purged.freedBytes).toBeGreaterThanOrEqual(
      Buffer.byteLength(`version zero ${"x".repeat("zero".length)}`) + Buffer.byteLength("orphan from interrupted upload"),
    );
    expect(purged.pendingTrashSnapshots).toBe(0);
    expect(purged.pendingGcHashes).toEqual([]);
    expect(purged.pendingGcBytes).toBe(0);
    expect(await repo.listSnapshotIds()).toEqual([day2.id, day1.id]);
    expect(await repo.listTrashSnapshots()).toEqual([]);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(day0Hash).split("/")))).toBe(false);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(orphan).split("/")))).toBe(false);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(day1Hash).split("/")))).toBe(true);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(day2Hash).split("/")))).toBe(true);
    expect(await exists(path.join(targetRoot, ...repo.objectKey(sharedHash).split("/")))).toBe(true);
    expect(await repo.listGcMarkers()).toEqual([]);
  });

  it("aborts cleanup before deleting anything when any active manifest is corrupt", async () => {
    const day0 = await snapshot("zero", 0);
    await snapshot("one", DAY);
    const day2 = await snapshot("two", 2 * DAY);
    const repo = new BackupRepository(target, SET_ID);
    const corruptPath = path.join(targetRoot, ...snapshotKey(SET_ID, day2.id).split("/"));
    await fs.writeFile(corruptPath, '{"format":"tampered"}');

    await expect(
      applyRetention(repo, new Date(base.getTime() + 20 * DAY), { days: 1, minPoints: 1, graceDays: 7 }),
    ).rejects.toThrow(/清单无效|清单/);
    expect(await repo.listSnapshotIds()).toContain(day0.id);
    expect(await repo.listSnapshotIds()).toContain(day2.id);
    expect(await repo.listTrashSnapshots()).toEqual([]);
    const objectEntries = await target.list(`.snapvault/${SET_ID}/objects/`);
    expect(objectEntries.length).toBeGreaterThanOrEqual(3);
    expect((await target.list(snapshotsPrefix(SET_ID))).length).toBe(3);
  });
});
