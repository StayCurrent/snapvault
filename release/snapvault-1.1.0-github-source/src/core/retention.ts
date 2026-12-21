import { SnapVaultError } from "./errors";
import { deleteReadableBackupFolder } from "./readable-backup";
import { trashSnapshotKey, type BackupRepository } from "./repository";
import type { CleanupResult, RetentionConfig, SnapshotManifest } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

export function validateRetentionConfig(config: RetentionConfig): RetentionConfig {
  const days = Number(config.days);
  const minPoints = Number(config.minPoints);
  const graceDays = Number(config.graceDays);
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    throw new SnapVaultError("INVALID_PLAN", "保留天数应为 1 到 3650 之间的整数。");
  }
  if (!Number.isInteger(minPoints) || minPoints < 1 || minPoints > 1000) {
    throw new SnapVaultError("INVALID_PLAN", "最少保留恢复点数应为 1 到 1000 之间的整数。");
  }
  if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 365) {
    throw new SnapVaultError("INVALID_PLAN", "删除宽限期应为 0 到 365 天之间的整数。");
  }
  return { days, minPoints, graceDays };
}

export function sortSnapshotsNewestFirst(snapshots: SnapshotManifest[]): SnapshotManifest[] {
  return [...snapshots].sort((a, b) => {
    const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (timeDiff !== 0) return timeDiff;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}

/** Snapshots that are older than the window and not protected by the minimum count. */
export function selectExpiredSnapshots(
  snapshots: SnapshotManifest[],
  now: Date,
  config: RetentionConfig,
): { expired: SnapshotManifest[]; retained: SnapshotManifest[] } {
  const policy = validateRetentionConfig(config);
  const sorted = sortSnapshotsNewestFirst(snapshots);
  const protectedIds = new Set(sorted.slice(0, policy.minPoints).map((snapshot) => snapshot.id));
  const cutoff = now.getTime() - policy.days * DAY_MS;
  const expired: SnapshotManifest[] = [];
  const retained: SnapshotManifest[] = [];
  for (const snapshot of sorted) {
    if (protectedIds.has(snapshot.id) || Date.parse(snapshot.createdAt) >= cutoff) retained.push(snapshot);
    else expired.push(snapshot);
  }
  return { expired, retained };
}

export interface RetentionPreview extends CleanupResult {
  expiryCutoff: string;
  graceDays: number;
}

/**
 * Non-mutating preview. It includes the grace-period trash in the retained set
 * because those files can still be recovered before their grace expires.
 */
export async function previewRetention(
  repo: BackupRepository,
  now: Date,
  config: RetentionConfig,
): Promise<RetentionPreview> {
  const policy = validateRetentionConfig(config);
  const snapshots = await repo.getAllSnapshots();
  const selection = selectExpiredSnapshots(snapshots, now, policy);
  const trash = await repo.listTrashSnapshots();
  const retainedHashes = new Set<string>();
  for (const snapshot of [...selection.retained, ...trash.map((entry) => entry.manifest)]) {
    for (const file of snapshot.files) retainedHashes.add(file.hash);
  }
  const objects = await repo.listObjects();
  const unprotected = objects.filter((entry) => !retainedHashes.has(entry.hash));
  const activeIds = new Set(snapshots.map((snapshot) => snapshot.id));
  return {
    removedSnapshotIds: [],
    retainedSnapshotIds: selection.retained.map((snapshot) => snapshot.id),
    deletedObjectHashes: [],
    pendingGcHashes: unprotected.map((entry) => entry.hash),
    freedBytes: unprotected.reduce((sum, entry) => sum + entry.info.size, 0),
    removedReadableFolders: [],
    pendingTrashSnapshots: new Set([...trash.map((entry) => entry.key), ...selection.expired.map((snapshot) => trashSnapshotKey(repo.backupSetId, snapshot.id))]).size,
    pendingGcBytes: unprotected.reduce((sum, entry) => sum + entry.info.size, 0),
    purgedTrashSnapshots: 0,
    expiryCutoff: new Date(now.getTime() - policy.days * DAY_MS).toISOString(),
    graceDays: policy.graceDays,
  };
}

function hashSet(manifests: Iterable<SnapshotManifest>): Set<string> {
  const hashes = new Set<string>();
  for (const manifest of manifests) {
    for (const file of manifest.files) hashes.add(file.hash);
  }
  return hashes;
}

/**
 * Apply retention with a two-stage safety net:
 *   1. an expired manifest is copied to trash and only then removed from the timeline;
 *   2. objects referenced by trashed or active manifests are protected. Objects that
 *      become unreferenced are marked with GC tombstones and physically deleted only
 *      after graceDays. A later cleanup re-checks references before deleting.
 *
 * The active snapshot list is validated first. If any manifest is corrupt or cannot
 * be parsed, cleanup is aborted without deleting anything.
 */
export async function applyRetention(
  repo: BackupRepository,
  now: Date,
  config: RetentionConfig,
  options: { purgeAll?: boolean } = {},
): Promise<CleanupResult> {
  const policy = validateRetentionConfig(config);
  const graceMs = policy.graceDays * DAY_MS;
  const purgeAll = options.purgeAll === true;
  const target = repo.target;
  const snapshots = await repo.getAllSnapshots();
  const selection = selectExpiredSnapshots(snapshots, now, policy);
  const result: CleanupResult = {
    removedSnapshotIds: [],
    retainedSnapshotIds: selection.retained.map((snapshot) => snapshot.id),
    deletedObjectHashes: [],
    pendingGcHashes: [],
    freedBytes: 0,
    removedReadableFolders: [],
    pendingTrashSnapshots: 0,
    pendingGcBytes: 0,
    purgedTrashSnapshots: 0,
  };

  // Trash manifests carry their own original createdAt, so the object listing's
  // lastModified (when the copy was written to trash) is the start of the grace window.
  let trash = await repo.listTrashSnapshots();
  // A visible readable folder is never kept for an expired recovery point. This
  // also retries a folder deletion that was interrupted on an earlier cleanup.
  for (const entry of trash) {
    const removed = await deleteReadableBackupFolder(target, entry.manifest.backupFolderName);
    if (removed > 0) result.removedReadableFolders.push(entry.manifest.backupFolderName);
  }
  const trashToPurge = [];
  for (const entry of trash) {
    if (purgeAll) {
      trashToPurge.push(entry);
      continue;
    }
    if (!entry.trashedAt) continue;
    const trashedAtMs = Date.parse(entry.trashedAt);
    if (Number.isFinite(trashedAtMs) && now.getTime() - trashedAtMs >= graceMs) trashToPurge.push(entry);
  }
  for (const entry of trashToPurge) {
    await target.delete(entry.key);
  }
  const purgedKeys = new Set(trashToPurge.map((entry) => entry.key));
  trash = trash.filter((entry) => !purgedKeys.has(entry.key));
  result.purgedTrashSnapshots = trashToPurge.length;
  const pendingTrashKeys = new Set(trash.map((entry) => entry.key));

  // Copy first, then remove from the active timeline. The extra copy means a cleanup
  // bug or a crash between these steps never loses the only manifest for an object.
  for (const snapshot of selection.expired) {
    await repo.writeTrashSnapshot(snapshot);
    const removed = await deleteReadableBackupFolder(target, snapshot.backupFolderName);
    if (removed > 0) result.removedReadableFolders.push(snapshot.backupFolderName);
    await target.delete(repo.snapshotKey(snapshot.id));
    result.removedSnapshotIds.push(snapshot.id);
    if (purgeAll) {
      await target.delete(trashSnapshotKey(repo.backupSetId, snapshot.id));
      result.purgedTrashSnapshots += 1;
    } else {
      pendingTrashKeys.add(trashSnapshotKey(repo.backupSetId, snapshot.id));
    }
  }

  const protectedHashes = hashSet([
    ...selection.retained,
    ...(purgeAll ? [] : selection.expired),
    ...trash.map((entry) => entry.manifest),
  ]);
  const markers = new Map((await repo.listGcMarkers()).map((marker) => [marker.hash, marker]));
  const objects = await repo.listObjects();
  const objectHashes = new Set(objects.map((entry) => entry.hash));

  for (const record of objects) {
    const marker = markers.get(record.hash);
    if (protectedHashes.has(record.hash)) {
      if (marker) await repo.deleteGcMarker(record.hash);
      continue;
    }
    if (purgeAll) {
      await target.delete(record.key);
      if (marker) await repo.deleteGcMarker(record.hash);
      result.deletedObjectHashes.push(record.hash);
      result.freedBytes += record.info.size;
      continue;
    }
    if (!marker) {
      await repo.writeGcMarker(record.hash, now);
      result.pendingGcHashes.push(record.hash);
      result.pendingGcBytes += record.info.size;
      continue;
    }
    const markedAt = Date.parse(marker.markedAt);
    if (Number.isFinite(markedAt) && now.getTime() - markedAt >= graceMs) {
      await target.delete(record.key);
      await repo.deleteGcMarker(record.hash);
      result.deletedObjectHashes.push(record.hash);
      result.freedBytes += record.info.size;
    } else {
      result.pendingGcHashes.push(record.hash);
      result.pendingGcBytes += record.info.size;
    }
  }
  // Delete tombstones whose object has already disappeared (manual removal or a prior
  // interrupted cleanup) so they cannot accumulate forever.
  for (const marker of markers.values()) {
    if (!objectHashes.has(marker.hash)) await repo.deleteGcMarker(marker.hash);
  }

  result.pendingTrashSnapshots = pendingTrashKeys.size;
  return result;
}
