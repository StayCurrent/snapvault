import { randomHex, sha256Hex, utf8ToBytes } from "./codec";
import { errorCode, SnapVaultError } from "./errors";
import {
  HASH_RE,
  isSnapshotId,
  makeSetMarker,
  parseManifest,
  parseSetMarker,
  serializeManifest,
  SET_ID_RE,
  validateBackupSetId,
  validateSnapshotId,
  type UnsignedManifest,
} from "./format";
import type { SetMarker, SnapshotManifest } from "./types";
import type { StorageTarget, StoredObjectInfo } from "../targets/target";

export const SET_MARKER_FILE = "snapvault-set.json";
/** Internal metadata/object namespace, hidden from SnapVault's user-facing backup list. */
export const INTERNAL_ROOT = ".snapvault";

export function setRootKey(backupSetId: string): string {
  return `${INTERNAL_ROOT}/${validateBackupSetId(backupSetId)}`;
}

export function markerKey(backupSetId: string): string {
  return `${setRootKey(backupSetId)}/${SET_MARKER_FILE}`;
}

export function snapshotKey(backupSetId: string, snapshotId: string): string {
  return `${setRootKey(backupSetId)}/snapshots/${validateSnapshotId(snapshotId)}.json`;
}

export function snapshotsPrefix(backupSetId: string): string {
  return `${setRootKey(backupSetId)}/snapshots/`;
}

export function objectsPrefix(backupSetId: string): string {
  return `${setRootKey(backupSetId)}/objects/sha256/`;
}

export function objectKey(backupSetId: string, hash: string): string {
  if (!HASH_RE.test(hash)) throw new SnapVaultError("INTEGRITY", "对象摘要格式不正确。");
  return `${objectsPrefix(backupSetId)}${hash.slice(0, 2)}/${hash}`;
}

export function trashSnapshotsPrefix(backupSetId: string): string {
  return `${setRootKey(backupSetId)}/trash/snapshots/`;
}

export function trashSnapshotKey(backupSetId: string, snapshotId: string): string {
  return `${trashSnapshotsPrefix(backupSetId)}${validateSnapshotId(snapshotId)}.json`;
}

export function trashGcPrefix(backupSetId: string): string {
  return `${setRootKey(backupSetId)}/trash/gc/`;
}

export function trashGcKey(backupSetId: string, hash: string): string {
  if (!HASH_RE.test(hash)) throw new SnapVaultError("INTEGRITY", "对象摘要格式不正确。");
  return `${trashGcPrefix(backupSetId)}${hash}.json`;
}

export interface ObjectRecord {
  hash: string;
  key: string;
  info: StoredObjectInfo;
}

export interface GcMarker {
  format: "snapvault-gc-marker";
  version: 1;
  hash: string;
  markedAt: string;
}

export class BackupRepository {
  readonly target: StorageTarget;
  readonly backupSetId: string;
  private readonly now: () => Date;

  constructor(target: StorageTarget, backupSetId: string, now: () => Date = () => new Date()) {
    validateBackupSetId(backupSetId);
    this.target = target;
    this.backupSetId = backupSetId;
    this.now = now;
  }

  snapshotKey(id: string): string {
    return snapshotKey(this.backupSetId, id);
  }

  objectKey(hash: string): string {
    return objectKey(this.backupSetId, hash);
  }

  private async readMarker(): Promise<SetMarker | null> {
    try {
      const raw = await this.target.get(markerKey(this.backupSetId));
      return parseSetMarker(raw);
    } catch (error) {
      if (errorCode(error) === "TARGET_NOT_FOUND") return null;
      throw error;
    }
  }

  async ensureSet(deviceName: string): Promise<SetMarker> {
    const existing = await this.readMarker();
    if (existing) {
      if (existing.backupSetId !== this.backupSetId) {
        throw new SnapVaultError("CONSISTENCY", "目标中的备份集标记与本地记录不一致，已停止操作。");
      }
      return existing;
    }
    const marker = makeSetMarker(this.backupSetId, this.now(), deviceName);
    const created = await this.target.putIfAbsent(
      markerKey(this.backupSetId),
      utf8ToBytes(JSON.stringify(marker)),
    );
    if (!created) {
      const raced = await this.readMarker();
      if (raced?.backupSetId === this.backupSetId) return raced;
      throw new SnapVaultError("CONSISTENCY", "目标中的备份集标记与本地记录不一致，已停止操作。");
    }
    return marker;
  }

  async hasObject(hash: string, expectedSize?: number): Promise<"missing" | "ok" | "wrong-size"> {
    const info = await this.target.head(this.objectKey(hash));
    if (!info) return "missing";
    if (expectedSize !== undefined && info.size !== expectedSize) return "wrong-size";
    return "ok";
  }

  /**
   * Store an immutable content-addressed object if it is absent. When repair is
   * requested, an existing object of the wrong size is overwritten with the
   * verified bytes; content addressing makes that overwrite idempotent.
   */
  async ensureObject(
    hash: string,
    data: Uint8Array,
    options?: { repair?: boolean },
  ): Promise<"uploaded" | "reused"> {
    if (!HASH_RE.test(hash) || sha256Hex(data) !== hash) {
      throw new SnapVaultError("INTEGRITY", "待上传内容与其声明的摘要不一致，已拒绝写入。");
    }
    const existing = await this.target.head(this.objectKey(hash));
    if (existing) {
      if (existing.size === data.byteLength) return "reused";
      if (!options?.repair) {
        throw new SnapVaultError(
          "CORRUPT_OBJECT",
          `备份目标中的对象 ${hash.slice(0, 12)}… 大小异常；请先运行一次全量备份或验证。`,
        );
      }
    }
    await this.target.put(this.objectKey(hash), data);
    const after = await this.target.head(this.objectKey(hash));
    if (!after || after.size !== data.byteLength) {
      throw new SnapVaultError("VERIFICATION_FAILED", "对象写入后校验失败，目标端的大小与预期不一致。");
    }
    return "uploaded";
  }

  async readObject(hash: string, expectedSize?: number): Promise<Uint8Array> {
    let data: Uint8Array;
    try {
      data = await this.target.get(this.objectKey(hash));
    } catch (error) {
      if (errorCode(error) === "TARGET_NOT_FOUND" || errorCode(error) === "OSS_NOT_FOUND") {
        throw new SnapVaultError("OBJECT_MISSING", `备份缺少数据对象 ${hash.slice(0, 12)}…，无法恢复。`, {
          cause: error,
        });
      }
      throw error;
    }
    if (
      data.byteLength !== (expectedSize ?? data.byteLength) ||
      sha256Hex(data) !== hash
    ) {
      throw new SnapVaultError("CORRUPT_OBJECT", `数据对象 ${hash.slice(0, 12)}… 校验失败，内容已损坏。`);
    }
    return data;
  }

  async commitSnapshot(manifest: SnapshotManifest): Promise<SnapshotManifest> {
    const bytes = utf8ToBytes(serializeManifest(manifest));
    const created = await this.target.putIfAbsent(this.snapshotKey(manifest.id), bytes);
    if (!created) {
      throw new SnapVaultError("TARGET_CONFLICT", "已存在相同标识的恢复点，未覆盖原有清单。");
    }
    return parseManifest(bytes);
  }

  async getSnapshotRaw(snapshotId: string): Promise<Uint8Array> {
    return this.target.get(snapshotKey(this.backupSetId, snapshotId));
  }

  async getSnapshot(snapshotId: string): Promise<SnapshotManifest> {
    const raw = await this.getSnapshotRaw(snapshotId);
    const manifest = parseManifest(raw);
    if (manifest.backupSetId !== this.backupSetId) {
      throw new SnapVaultError("BAD_MANIFEST", "恢复点属于另一个备份集，已拒绝使用。");
    }
    return manifest;
  }

  async listSnapshotIds(): Promise<string[]> {
    const prefix = snapshotsPrefix(this.backupSetId);
    const entries = await this.target.list(prefix);
    const ids: string[] = [];
    for (const entry of entries) {
      if (!entry.key.startsWith(prefix) || !entry.key.endsWith(".json")) continue;
      const id = entry.key.slice(prefix.length, -".json".length);
      if (isSnapshotId(id) && !id.includes("/")) ids.push(id);
    }
    return [...new Set(ids)].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  }

  async getLatestSnapshot(): Promise<SnapshotManifest | null> {
    const ids = await this.listSnapshotIds();
    for (const id of ids) {
      return this.getSnapshot(id);
    }
    return null;
  }

  /** Returns snapshots from newest to oldest. Any invalid manifest aborts the operation. */
  async getAllSnapshots(): Promise<SnapshotManifest[]> {
    const ids = await this.listSnapshotIds();
    const manifests: SnapshotManifest[] = [];
    for (const id of ids) {
      try {
        manifests.push(await this.getSnapshot(id));
      } catch (error) {
        if (error instanceof SnapVaultError && error.code === "BAD_MANIFEST") {
          throw new SnapVaultError("BAD_MANIFEST", `恢复点 ${id} 的清单无效：${error.message}`, { cause: error });
        }
        throw error;
      }
    }
    return manifests;
  }

  async listObjects(): Promise<ObjectRecord[]> {
    const prefix = objectsPrefix(this.backupSetId);
    const entries = await this.target.list(prefix);
    const records: ObjectRecord[] = [];
    for (const entry of entries) {
      if (!entry.key.startsWith(prefix)) continue;
      const remainder = entry.key.slice(prefix.length);
      const parts = remainder.split("/");
      if (parts.length !== 2) continue;
      const hash = parts[1];
      if (!hash || !HASH_RE.test(hash)) continue;
      records.push({ hash, key: entry.key, info: entry });
    }
    return records;
  }

  async writeTrashSnapshot(manifest: SnapshotManifest): Promise<void> {
    const raw = utf8ToBytes(serializeManifest(manifest));
    const created = await this.target.putIfAbsent(trashSnapshotKey(this.backupSetId, manifest.id), raw);
    if (!created) {
      const existing = parseManifest(await this.target.get(trashSnapshotKey(this.backupSetId, manifest.id)));
      if (existing.checksum !== manifest.checksum) {
        throw new SnapVaultError("CONSISTENCY", "回收区中已有同名但内容不同的恢复点清单。");
      }
    }
  }

  async listTrashSnapshots(): Promise<Array<{ key: string; manifest: SnapshotManifest; trashedAt?: string }>> {
    const prefix = trashSnapshotsPrefix(this.backupSetId);
    const entries = await this.target.list(prefix);
    const results: Array<{ key: string; manifest: SnapshotManifest; trashedAt?: string }> = [];
    for (const entry of entries) {
      if (!entry.key.endsWith(".json")) continue;
      try {
        const manifest = parseManifest(await this.target.get(entry.key));
        if (manifest.backupSetId === this.backupSetId) {
          results.push({ key: entry.key, manifest, ...(entry.lastModified ? { trashedAt: entry.lastModified } : {}) });
        }
      } catch (error) {
        if (error instanceof SnapVaultError && error.code === "TARGET_NOT_FOUND") continue;
        throw error;
      }
    }
    return results;
  }

  async readGcMarker(hash: string): Promise<GcMarker | null> {
    try {
      const raw = await this.target.get(trashGcKey(this.backupSetId, hash));
      const parsed = JSON.parse(new TextDecoder().decode(raw)) as Partial<GcMarker>;
      if (
        parsed.format === "snapvault-gc-marker" &&
        parsed.version === 1 &&
        parsed.hash === hash &&
        typeof parsed.markedAt === "string" &&
        !Number.isNaN(Date.parse(parsed.markedAt))
      ) {
        return parsed as GcMarker;
      }
      return null;
    } catch (error) {
      if (errorCode(error) === "TARGET_NOT_FOUND") return null;
      throw error;
    }
  }

  async writeGcMarker(hash: string, markedAt: Date): Promise<GcMarker> {
    const marker: GcMarker = {
      format: "snapvault-gc-marker",
      version: 1,
      hash,
      markedAt: markedAt.toISOString(),
    };
    const created = await this.target.putIfAbsent(
      trashGcKey(this.backupSetId, hash),
      utf8ToBytes(JSON.stringify(marker)),
    );
    if (created) return marker;
    const existing = await this.readGcMarker(hash);
    if (existing) return existing;
    // An unreadable/legacy marker must not make deletion happen earlier than grace allows.
    const replacement = { ...marker, markedAt: markedAt.toISOString() };
    await this.target.put(trashGcKey(this.backupSetId, hash), utf8ToBytes(JSON.stringify(replacement)));
    return replacement;
  }

  async deleteGcMarker(hash: string): Promise<void> {
    await this.target.delete(trashGcKey(this.backupSetId, hash));
  }

  async listGcMarkers(): Promise<GcMarker[]> {
    const prefix = trashGcPrefix(this.backupSetId);
    const entries = await this.target.list(prefix);
    const markers: GcMarker[] = [];
    for (const entry of entries) {
      if (!entry.key.endsWith(".json")) continue;
      const hash = entry.key.slice(prefix.length, -".json".length);
      if (!HASH_RE.test(hash)) continue;
      const marker = await this.readGcMarker(hash);
      if (marker) markers.push(marker);
    }
    return markers;
  }
}

export interface DiscoveredSet {
  marker: SetMarker;
  snapshotIds: string[];
}

export interface DiscoverSetsResult {
  sets: DiscoveredSet[];
  unreadable: string[];
}

/** Discover backup sets without needing any local state, for restore on a new device. */
export async function discoverBackupSets(target: StorageTarget): Promise<DiscoverSetsResult> {
  const dirs = await target.listDirs(INTERNAL_ROOT);
  const sets: DiscoveredSet[] = [];
  const unreadable: string[] = [];
  for (const dir of dirs) {
    if (!SET_ID_RE.test(dir)) continue;
    try {
      const marker = parseSetMarker(await target.get(markerKey(dir)));
      if (marker.backupSetId !== dir) {
        unreadable.push(dir);
        continue;
      }
      const repo = new BackupRepository(target, dir);
      const snapshotIds = await repo.listSnapshotIds();
      sets.push({ marker, snapshotIds });
    } catch (error) {
      if (errorCode(error) === "TARGET_NOT_FOUND" || errorCode(error) === "OSS_NOT_FOUND") continue;
      unreadable.push(dir);
    }
  }
  return { sets, unreadable };
}

export function randomProbeId(): string {
  return randomHex(8);
}
