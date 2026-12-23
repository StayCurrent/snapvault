import { makeBackupFolderName, makeManifest, makeSnapshotId, type UnsignedManifest } from "./format";
import { throwIfAborted } from "./errors";
import { BackupRepository } from "./repository";
import { readSourceFile, scanVaultTree } from "./source";
import type {
  BackupMode,
  BackupProfile,
  BackupProgress,
  BackupRunResult,
  SnapshotFileEntry,
  SnapshotManifest,
  SnapshotRunStats,
} from "./types";
import type { StorageTarget } from "../targets/target";

export interface BackupEngineOptions {
  target: StorageTarget;
  backupSetId: string;
  vaultRoot: string;
  profile: BackupProfile;
  deviceId: string;
  deviceName: string;
  signal?: AbortSignal;
  /** Called after this run successfully uploaded (or repaired) one object. */
  onObjectUploaded?: (hash: string) => void;
  now?: () => Date;
  onProgress?: (progress: BackupProgress) => void;
}

/**
 * Builds a complete snapshot manifest, uploads only missing immutable objects,
 * and commits the manifest last. Every successful snapshot is directly
 * restorable without replaying a chain of incremental patches.
 */
export class BackupEngine {
  private readonly options: BackupEngineOptions;
  private readonly now: () => Date;
  private readonly repo: BackupRepository;

  constructor(options: BackupEngineOptions) {
    this.options = options;
    this.now = options.now ?? (() => new Date());
    this.repo = new BackupRepository(options.target, options.backupSetId, this.now);
  }

  private progress(progress: BackupProgress): void {
    try {
      this.options.onProgress?.(progress);
    } catch {
      // UI progress reporting must never be able to fail a backup.
    }
  }

  async run(requestedMode: BackupMode): Promise<BackupRunResult> {
    const { signal, target, backupSetId, deviceName, deviceId, profile, vaultRoot } = this.options;
    throwIfAborted(signal);
    this.progress({ phase: "preparing" });
    await this.repo.ensureSet(deviceName);

    const previous: SnapshotManifest | null = await this.repo.getLatestSnapshot();
    const mode: BackupMode = requestedMode === "incremental" && previous ? "incremental" : "full";
    const previousByPath = new Map((previous?.files ?? []).map((entry) => [entry.path, entry]));

    this.progress({ phase: "scanning" });
    const tree = await scanVaultTree(vaultRoot, profile, { signal });
    const warnings = [...tree.warnings];
    const entries: SnapshotFileEntry[] = [];
    const knownRemoteHashes = new Set((previous?.files ?? []).map((entry) => entry.hash));
    const verifiedFullHashes = new Set<string>();
    const runStats: SnapshotRunStats = { uploadedObjects: 0, uploadedBytes: 0, reusedObjects: 0 };
    let processed = 0;

    for (const file of tree.files) {
      throwIfAborted(signal);
      const prior = previousByPath.get(file.path);
      let entry: SnapshotFileEntry;

      const metadataUnchanged =
        mode === "incremental" &&
        prior !== undefined &&
        prior.size === file.size &&
        prior.mtimeMs === file.mtimeMs;

      if (metadataUnchanged && prior) {
        entry = { ...prior };
        runStats.reusedObjects += 1;
      } else {
        const read = await readSourceFile(file, signal);
        if (read === null) {
          warnings.push(`文件在扫描后消失或不再是普通文件，未纳入本次快照：${file.path}`);
          processed += 1;
          this.progress({
            phase: "scanning",
            processed,
            total: tree.files.length,
            currentPath: file.path,
            uploadedObjects: runStats.uploadedObjects,
            uploadedBytes: runStats.uploadedBytes,
          });
          continue;
        }
        entry = read.entry;

        if (mode === "full") {
          if (!verifiedFullHashes.has(entry.hash)) {
            this.progress({
              phase: "uploading",
              processed,
              total: tree.files.length,
              currentPath: file.path,
            });
            const result = await this.repo.ensureObject(entry.hash, read.data, { repair: true });
            verifiedFullHashes.add(entry.hash);
            if (result === "uploaded") {
              this.options.onObjectUploaded?.(entry.hash);
              runStats.uploadedObjects += 1;
              runStats.uploadedBytes += read.data.byteLength;
            } else {
              runStats.reusedObjects += 1;
            }
          } else {
            runStats.reusedObjects += 1;
          }
          knownRemoteHashes.add(entry.hash);
        } else if (!knownRemoteHashes.has(entry.hash)) {
          this.progress({
            phase: "uploading",
            processed,
            total: tree.files.length,
            currentPath: file.path,
          });
          const result = await this.repo.ensureObject(entry.hash, read.data, { repair: false });
          knownRemoteHashes.add(entry.hash);
          if (result === "uploaded") {
            this.options.onObjectUploaded?.(entry.hash);
            runStats.uploadedObjects += 1;
            runStats.uploadedBytes += read.data.byteLength;
          } else {
            runStats.reusedObjects += 1;
          }
        } else {
          runStats.reusedObjects += 1;
        }
      }

      entries.push(entry);
      processed += 1;
      this.progress({
        phase: "scanning",
        processed,
        total: tree.files.length,
        currentPath: file.path,
        uploadedObjects: runStats.uploadedObjects,
        uploadedBytes: runStats.uploadedBytes,
      });
    }

    const currentPaths = new Set(entries.map((entry) => entry.path));
    let added = 0;
    let modified = 0;
    let deleted = 0;
    let unchanged = 0;
    for (const entry of entries) {
      const prior = previousByPath.get(entry.path);
      if (!prior) added += 1;
      else if (prior.hash === entry.hash && prior.size === entry.size) unchanged += 1;
      else modified += 1;
    }
    for (const prior of previousByPath.keys()) {
      if (!currentPaths.has(prior)) deleted += 1;
    }

    throwIfAborted(signal);
    this.progress({ phase: "sealing" });
    let sealedAt = this.now();
    if (previous) {
      const previousMs = Date.parse(previous.createdAt);
      if (Number.isFinite(previousMs) && sealedAt.getTime() <= previousMs) {
        // Keep the timeline strictly increasing even if two tiny backups finish within
        // one millisecond or the system clock moves backwards.
        sealedAt = new Date(previousMs + 1);
      }
    }
    const id = makeSnapshotId(sealedAt, mode);
    const totalBytes = entries.reduce((sum, entry) => sum + entry.size, 0);
    if (!Number.isSafeInteger(totalBytes)) {
      throw new Error("Knowledge base is too large to describe in a snapshot manifest.");
    }
    const unsigned: UnsignedManifest = {
      format: "snapvault-snapshot",
      version: 1,
      id,
      backupSetId,
      mode,
      createdAt: sealedAt.toISOString(),
      backupFolderName: makeBackupFolderName(sealedAt, mode),
      deviceId,
      deviceName,
      profile,
      ...(previous ? { previousSnapshotId: previous.id } : {}),
      files: entries,
      directories: tree.directories,
      totalBytes,
      warnings,
      stats: { added, modified, deleted, unchanged: unchanged },
    };
    const manifest = makeManifest(unsigned, entries);
    const committed = await this.repo.commitSnapshot(manifest);
    return { manifest: committed, runStats };
  }
}
