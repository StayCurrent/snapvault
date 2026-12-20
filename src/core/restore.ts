import type { Stats } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { randomHex } from "./codec";
import { errorCode, throwIfAborted, SnapVaultError } from "./errors";
import { validateManifestShape } from "./format";
import { validateVaultRelativePath } from "./path-utils";
import type { BackupRepository } from "./repository";
import type { BackupProgress, RestoreResult, SnapshotFileEntry, SnapshotManifest } from "./types";

export interface RestoreOptions {
  destinationDir: string;
  /**
   * Optional vault-relative file or directory paths. When omitted, the entire
   * snapshot is restored. The selection is always restored to a fresh location.
   */
  selectedPaths?: string[];
  signal?: AbortSignal;
  onProgress?: (progress: BackupProgress) => void;
}

const WINDOWS_INVALID_SEGMENT = /[<>:"|?*]/;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) <= 0x1f) return true;
  }
  return false;
}

function assertPortableForCurrentOs(relative: string): void {
  if (process.platform !== "win32") return;
  for (const segment of relative.split("/")) {
    if (
      WINDOWS_INVALID_SEGMENT.test(segment) ||
      hasControlCharacter(segment) ||
      segment.endsWith(".") ||
      segment.endsWith(" ") ||
      WINDOWS_RESERVED.test(segment)
    ) {
      throw new SnapVaultError(
        "INVALID_RESTORE_PATH",
        `备份中的路径无法在 Windows 上恢复：${relative}。可以在 macOS 或 Linux 上恢复这份备份。`,
      );
    }
  }
}

function normalizedSelection(selectedPaths?: string[]): Set<string> | undefined {
  if (!selectedPaths || selectedPaths.length === 0) return undefined;
  const normalized = new Set<string>();
  for (const raw of selectedPaths) {
    const value = raw.trim().replace(/^\/+|\/+$/g, "");
    if (!value) continue;
    validateVaultRelativePath(value);
    normalized.add(value);
  }
  return normalized.size > 0 ? normalized : undefined;
}

function selectionIncludes(selection: Set<string>, candidate: string): boolean {
  for (const selected of selection) {
    if (candidate === selected || candidate.startsWith(`${selected}/`)) return true;
  }
  return false;
}

function isSelectedOrAncestor(selection: Set<string>, candidate: string): boolean {
  for (const selected of selection) {
    if (selected === candidate || selected.startsWith(`${candidate}/`)) return true;
  }
  return false;
}

function parentDirectories(filePath: string): string[] {
  const parts = filePath.split("/");
  const parents: string[] = [];
  for (let i = 1; i < parts.length; i += 1) parents.push(parts.slice(0, i).join("/"));
  return parents;
}

/**
 * Restore to a new folder. All bytes are downloaded and verified in a staging
 * directory outside the destination. The destination is published only after
 * every selected file has passed SHA-256 and size checks.
 */
export async function restoreSnapshot(
  repo: BackupRepository,
  manifestInput: SnapshotManifest,
  options: RestoreOptions,
): Promise<RestoreResult> {
  const manifest = validateManifestShape(manifestInput);
  if (manifest.backupSetId !== repo.backupSetId) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点不属于当前备份集，已拒绝恢复。");
  }
  if (!options.destinationDir || !path.isAbsolute(options.destinationDir)) {
    throw new SnapVaultError("BAD_DESTINATION", "恢复位置必须是绝对路径。");
  }
  const destination = path.resolve(options.destinationDir);
  if (destination === path.parse(destination).root) {
    throw new SnapVaultError("BAD_DESTINATION", "不能把知识库直接恢复到磁盘根目录，请新建一个子文件夹。");
  }
  const selection = normalizedSelection(options.selectedPaths);

  let selectedFiles: SnapshotFileEntry[];
  let selectedDirectories: string[];
  if (!selection) {
    selectedFiles = manifest.files;
    selectedDirectories = manifest.directories;
  } else {
    for (const selected of selection) {
      assertPortableForCurrentOs(selected);
      const matched =
        manifest.directories.includes(selected) || manifest.files.some((file) => file.path === selected);
      if (!matched) {
        throw new SnapVaultError("INVALID_RESTORE_PATH", `备份中找不到要恢复的路径：${selected}`);
      }
    }
    selectedFiles = manifest.files.filter((file) => selectionIncludes(selection, file.path));
    const directories = new Set<string>();
    for (const directory of manifest.directories) {
      if (selectionIncludes(selection, directory) || isSelectedOrAncestor(selection, directory)) {
        directories.add(directory);
      }
    }
    for (const file of selectedFiles) {
      for (const parent of parentDirectories(file.path)) directories.add(parent);
    }
    selectedDirectories = [...directories].sort();
  }

  for (const item of [...selectedFiles.map((file) => file.path), ...selectedDirectories]) {
    validateVaultRelativePath(item);
    assertPortableForCurrentOs(item);
  }

  let destinationExisted = false;
  try {
    const stat = await fs.lstat(destination);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new SnapVaultError("BAD_DESTINATION", "恢复位置已存在，并且不是一个普通文件夹。请选择新文件夹。");
    }
    const children = await fs.readdir(destination);
    if (children.length > 0) {
      throw new SnapVaultError("BAD_DESTINATION", "恢复位置不是空文件夹。为保护现有数据，请选择一个新位置或空文件夹。");
    }
    destinationExisted = true;
  } catch (error) {
    if (errorCode(error) !== "ENOENT") {
      if (error instanceof SnapVaultError) throw error;
      throw new SnapVaultError("BAD_DESTINATION", "无法检查恢复位置。", { cause: error });
    }
  }

  const parent = path.dirname(destination);
  let staging = "";
  try {
    await fs.mkdir(parent, { recursive: true });
    staging = await fs.mkdtemp(path.join(parent, `.${path.basename(destination)}.snapvault-restore-`));
    if (!staging) staging = path.join(parent, `.${path.basename(destination)}.snapvault-restore-${randomHex(8)}`);

    for (const directory of selectedDirectories) {
      await fs.mkdir(path.join(staging, ...directory.split("/")), { recursive: true });
    }

    let restoredFiles = 0;
    let restoredBytes = 0;
    for (const file of selectedFiles) {
      throwIfAborted(options.signal);
      const data = await repo.readObject(file.hash, file.size);
      const targetPath = path.join(staging, ...file.path.split("/"));
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, data, { flag: "wx" });
      try {
        const mtime = new Date(file.mtimeMs);
        if (!Number.isNaN(mtime.valueOf())) await fs.utimes(targetPath, mtime, mtime);
      } catch {
        // Modification time preservation is best-effort and never affects restored content.
      }
      restoredFiles += 1;
      restoredBytes += data.byteLength;
      try {
        options.onProgress?.({
          phase: "restoring",
          processed: restoredFiles,
          total: selectedFiles.length,
          currentPath: file.path,
        });
      } catch {
        // UI progress reporting must never break a restore.
      }
    }
    throwIfAborted(options.signal);

    if (destinationExisted) {
      // Publish only into an empty directory; roll back our own moved entries on failure.
      const moved: string[] = [];
      try {
        const entries = await fs.readdir(staging);
        for (const entry of entries) {
          const targetPath = path.join(destination, entry);
          await fs.rename(path.join(staging, entry), targetPath);
          moved.push(targetPath);
        }
      } catch (error) {
        for (const targetPath of moved) await fs.rm(targetPath, { recursive: true, force: true }).catch(() => undefined);
        throw error;
      }
      await fs.rm(staging, { recursive: true, force: true }).catch(() => undefined);
    } else {
      try {
        await fs.rename(staging, destination);
      } catch (error) {
        const code = errorCode(error);
        if (code === "EEXIST" || code === "ENOTEMPTY" || code === "EPERM") {
          throw new SnapVaultError("BAD_DESTINATION", "恢复位置在下载期间出现了其他文件，未覆盖它。请选择新位置。", {
            cause: error,
          });
        }
        throw error;
      }
    }
    return {
      snapshotId: manifest.id,
      destination,
      restoredFiles,
      restoredBytes,
      restoredDirectories: selectedDirectories.length,
      skippedFiles: manifest.files.length - selectedFiles.length,
    };
  } catch (error) {
    if (staging) await fs.rm(staging, { recursive: true, force: true }).catch(() => undefined);
    if (error instanceof SnapVaultError) throw error;
    throw new SnapVaultError("BAD_DESTINATION", `恢复没有完成，当前知识库未被修改：${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
}
