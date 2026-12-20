import { throwIfAborted, SnapVaultError } from "./errors";
import { isBackupFolderName, validateManifestShape } from "./format";
import { validateVaultRelativePath } from "./path-utils";
import type { BackupRepository } from "./repository";
import type {
  BackupProgress,
  ReadableBackupMode,
  ReadableBackupResult,
  SnapshotManifest,
} from "./types";
import type { StorageTarget } from "../targets/target";

/**
 * Visible backup folder path relative to the target root, for example:
 *   2026-12-19_16-58-03.427_全量/Notes/Plan.md
 *
 * `.snapvault/**` is internal metadata and objects; visible folders contain
 * only original source files, with no marker/manifest/state files mixed in.
 */
export function readableBackupFileKey(folderName: string, relativePath: string): string {
  if (!isBackupFolderName(folderName)) {
    throw new SnapVaultError("BAD_MANIFEST", "备份文件夹名称格式不正确。");
  }
  validateVaultRelativePath(relativePath);
  return `${folderName}/${relativePath}`;
}

export function readableBackupPrefix(folderName: string): string {
  if (!isBackupFolderName(folderName)) {
    throw new SnapVaultError("BAD_MANIFEST", "备份文件夹名称格式不正确。");
  }
  return `${folderName}/`;
}

function readableIncludesFile(mode: Exclude<ReadableBackupMode, "off">, relativePath: string): boolean {
  if (mode === "all" || mode === "delta-all") return true;
  return relativePath.toLowerCase().endsWith(".md");
}

export function isDeltaReadableMode(mode: ReadableBackupMode): boolean {
  return mode === "delta-markdown" || mode === "delta-all";
}

/**
 * Publish one browsable backup folder for a committed snapshot. The folder name
 * is the local timestamp (with milliseconds) plus 全量/增量.
 *
 * For "markdown" the folder contains the complete .md source tree at that
 * recovery point; "all" also contains attachments. Bytes come from verified
 * snapshot objects. "delta-markdown" and "delta-all" keep full folders complete
 * but limit an incremental folder to files that were added or whose content
 * changed relative to the immediately previous snapshot. Deletions cannot be
 * represented in a browsable tree and remain authoritative in the checksummed
 * snapshots. A failed/aborted publish removes its partial folder; the
 * authoritative checksummed snapshot is already committed either way.
 */
export async function materializeReadableBackup(
  repo: BackupRepository,
  manifestInput: SnapshotManifest,
  mode: ReadableBackupMode,
  options?: { signal?: AbortSignal; onProgress?: (progress: BackupProgress) => void; now?: () => Date },
): Promise<ReadableBackupResult> {
  if (mode === "off") {
    throw new SnapVaultError("INVALID_PLAN", "可读备份文件夹处于关闭状态，不应调用生成。");
  }
  const manifest = validateManifestShape(manifestInput);
  if (manifest.backupSetId !== repo.backupSetId) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点不属于当前备份集。");
  }
  const folderName = manifest.backupFolderName;
  const prefix = readableBackupPrefix(folderName);
  const target = repo.target;
  const existing = await target.list(prefix);
  if (existing.length > 0) {
    throw new SnapVaultError(
      "TARGET_CONFLICT",
      `目标中已经存在名为“${folderName}”的备份文件夹，未覆盖它。请检查目标是否被另一个计划共用。`,
    );
  }
  let desired = manifest.files.filter((file) => readableIncludesFile(mode, file.path));
  if (isDeltaReadableMode(mode) && manifest.mode === "incremental") {
    if (!manifest.previousSnapshotId) {
      throw new SnapVaultError("BAD_MANIFEST", "增量恢复点缺少前一个恢复点，无法生成仅变化的可读备份文件夹。");
    }
    const previous = await repo.getSnapshot(manifest.previousSnapshotId);
    const previousByPath = new Map(previous.files.map((file) => [file.path, file]));
    desired = desired.filter((file) => {
      const prior = previousByPath.get(file.path);
      return !prior || prior.hash !== file.hash || prior.size !== file.size;
    });
  }
  let uploadedFiles = 0;
  let totalBytes = 0;
  try {
    for (const file of desired) {
      throwIfAborted(options?.signal);
      const data = await repo.readObject(file.hash, file.size);
      await target.put(readableBackupFileKey(folderName, file.path), data);
      uploadedFiles += 1;
      totalBytes += data.byteLength;
      try {
        options?.onProgress?.({
          phase: "publishing",
          processed: uploadedFiles,
          total: desired.length,
          currentPath: file.path,
        });
      } catch {
        // Progress rendering must never be able to break the publish.
      }
    }
    throwIfAborted(options?.signal);
  } catch (error) {
    // Only this newly-created, plugin-owned visible folder is removed. No
    // pre-existing target files can be touched because the collision check passed.
    await deleteReadableBackupFolder(target, folderName).catch(() => undefined);
    throw error;
  }
  return {
    mode,
    snapshotId: manifest.id,
    folderName,
    folderCreated: desired.length > 0,
    files: desired.length,
    uploadedFiles,
    totalBytes,
    createdAt: (options?.now ?? (() => new Date()))().toISOString(),
  };
}

/** Delete a SnapVault-owned visible backup folder (idempotent). */
export async function deleteReadableBackupFolder(target: StorageTarget, folderName: string): Promise<number> {
  return target.deletePrefix(readableBackupPrefix(folderName));
}

/** Only timestamp-named visible folders are returned; `.snapvault` internals are hidden. */
export async function listReadableBackupFolders(target: StorageTarget): Promise<string[]> {
  const dirs = await target.listDirs("");
  return dirs.filter((name) => isBackupFolderName(name)).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
}
