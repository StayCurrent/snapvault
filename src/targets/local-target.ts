import { constants as fsConstants } from "node:fs";
import type { Dirent } from "node:fs";
import fs from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import path from "node:path";
import { randomHex } from "../core/codec";
import { describeError, errorCode, SnapVaultError } from "../core/errors";
import { normalizeSlashes, storageKeySegments } from "../core/path-utils";
import type { PutOptions, StorageTarget, StoredObjectInfo } from "./target";

function wrapLocalError(error: unknown, action: string): SnapVaultError {
  if (error instanceof SnapVaultError) return error;
  const code = errorCode(error);
  if (code === "EROFS") return new SnapVaultError("TARGET_READ_ONLY", "目标文件夹是只读的。", { cause: error });
  if (code === "EACCES" || code === "EPERM") {
    return new SnapVaultError("TARGET_ACCESS", `无法${action}本地备份文件夹，请检查访问权限。`, { cause: error });
  }
  if (code === "ENOSPC") {
    return new SnapVaultError("TARGET_ACCESS", "本地磁盘空间不足，无法完成备份写入。", { cause: error });
  }
  return new SnapVaultError("TARGET_ACCESS", `无法${action}本地备份文件夹：${describeError(error)}`, { cause: error });
}

export class LocalTarget implements StorageTarget {
  readonly kind = "local" as const;
  readonly root: string;
  readonly description: string;

  constructor(root: string) {
    if (typeof root !== "string" || root.trim() === "") {
      throw new SnapVaultError("BAD_TARGET_CONFIG", "请填写本地备份文件夹的绝对路径。");
    }
    if (!path.isAbsolute(root)) {
      throw new SnapVaultError("BAD_TARGET_CONFIG", "本地 / NAS 备份文件夹必须是绝对路径（NAS 请先由操作系统挂载）。");
    }
    this.root = path.resolve(root);
    this.description = `本地 / NAS 目标文件夹：${this.root}`;
  }

  private resolveKey(key: string, allowTrailingSlash = false): string {
    const segments = storageKeySegments(key, allowTrailingSlash);
    const resolved = path.resolve(this.root, ...segments);
    const relative = path.relative(this.root, resolved);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new SnapVaultError("BAD_TARGET_CONFIG", "备份对象路径超出了目标文件夹。");
    }
    return resolved;
  }

  async testConnection(): Promise<void> {
    try {
      await fs.mkdir(this.root, { recursive: true });
      const key = `.snapvault-probe/${randomHex(8)}.txt`;
      const payload = new TextEncoder().encode(`snapvault-probe:${Date.now()}`);
      await this.put(key, payload, { forbidOverwrite: true });
      const roundTrip = await this.get(key);
      await this.delete(key);
      if (roundTrip.byteLength !== payload.byteLength || roundTrip[0] !== payload[0]) {
        throw new SnapVaultError("VERIFICATION_FAILED", "写入后读回的内容不一致。");
      }
    } catch (error) {
      throw wrapLocalError(error, "读写的");
    }
  }

  async put(key: string, data: Uint8Array, options?: PutOptions): Promise<void> {
    const filePath = this.resolveKey(key);
    const directory = path.dirname(filePath);
    const temporary = path.join(directory, `.${path.basename(filePath)}.${randomHex(4)}.tmp`);
    try {
      await fs.mkdir(directory, { recursive: true });
      const handle: FileHandle = await fs.open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(data);
        await handle.sync();
      } finally {
        await handle.close();
      }

      if (options?.forbidOverwrite) {
        try {
          // A hard link publishes the fully written temporary file atomically and fails if
          // the final name exists. This prevents a crash from leaving a half-written manifest.
          await fs.link(temporary, filePath);
        } catch (error) {
          const code = errorCode(error);
          if (code === "EEXIST") {
            throw new SnapVaultError("TARGET_CONFLICT", "目标中已存在同名对象，未覆盖它。", { cause: error });
          }
          if (code === "EPERM" || code === "ENOTSUP" || code === "EXDEV") {
            // Some removable/network filesystems do not support hard links. Copy with an
            // exclusive-create flag is the best available fallback on those filesystems.
            try {
              await fs.copyFile(temporary, filePath, fsConstants.COPYFILE_EXCL);
            } catch (copyError) {
              if (errorCode(copyError) === "EEXIST") {
                throw new SnapVaultError("TARGET_CONFLICT", "目标中已存在同名对象，未覆盖它。", {
                  cause: copyError,
                });
              }
              throw copyError;
            }
          } else {
            throw error;
          }
        }
        await fs.rm(temporary, { force: true });
        return;
      }

      try {
        await fs.rename(temporary, filePath);
      } catch (error) {
        const code = errorCode(error);
        if (process.platform === "win32" && (code === "EEXIST" || code === "EPERM")) {
          // Windows cannot always replace an existing file with rename. Objects are immutable
          // by convention, so removing an existing destination here is a repair overwrite.
          await fs.rm(filePath, { force: true });
          await fs.rename(temporary, filePath);
        } else {
          throw error;
        }
      }
    } catch (error) {
      throw wrapLocalError(error, "写入");
    } finally {
      await fs.rm(temporary, { force: true }).catch(() => undefined);
    }
  }

  async get(key: string): Promise<Uint8Array> {
    const filePath = this.resolveKey(key);
    try {
      const data = await fs.readFile(filePath);
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    } catch (error) {
      if (errorCode(error) === "ENOENT") {
        throw new SnapVaultError("TARGET_NOT_FOUND", "备份目标中找不到所需的数据对象。", { cause: error });
      }
      throw wrapLocalError(error, "读取");
    }
  }

  async head(key: string): Promise<StoredObjectInfo | null> {
    const filePath = this.resolveKey(key);
    try {
      const stat = await fs.stat(filePath);
      if (!stat.isFile()) return null;
      return { key, size: stat.size, lastModified: stat.mtime.toISOString() };
    } catch (error) {
      if (errorCode(error) === "ENOENT" || errorCode(error) === "ENOTDIR") return null;
      throw wrapLocalError(error, "检查");
    }
  }

  async putIfAbsent(key: string, data: Uint8Array): Promise<boolean> {
    try {
      await this.put(key, data, { forbidOverwrite: true });
      return true;
    } catch (error) {
      if (errorCode(error) === "TARGET_CONFLICT") return false;
      throw error;
    }
  }

  async list(prefix: string): Promise<StoredObjectInfo[]> {
    try {
      const segments = storageKeySegments(prefix, true);
      const start = path.resolve(this.root, ...segments);
      let directory: string;
      if (prefix === "" || prefix.endsWith("/")) {
        directory = start;
      } else {
        directory = path.dirname(start);
      }
      const results: StoredObjectInfo[] = [];
      const walk = async (dir: string, relativeDir: string): Promise<void> => {
        let entries: Dirent[];
        try {
          entries = await fs.readdir(dir, { withFileTypes: true });
        } catch (error) {
          if (errorCode(error) === "ENOENT" || errorCode(error) === "ENOTDIR") return;
          throw error;
        }
        for (const entry of entries) {
          if (entry.isSymbolicLink()) continue;
          const absolute = path.join(dir, entry.name);
          const relative = normalizeSlashes(relativeDir ? `${relativeDir}/${entry.name}` : entry.name);
          if (entry.isDirectory()) {
            await walk(absolute, relative);
          } else if (entry.isFile() && relative.startsWith(prefix)) {
            const stat = await fs.stat(absolute);
            results.push({ key: relative, size: stat.size, lastModified: stat.mtime.toISOString() });
          }
        }
      };
      await walk(directory, normalizeSlashes(path.relative(this.root, directory)));
      return results.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    } catch (error) {
      throw wrapLocalError(error, "列出");
    }
  }

  async listDirs(prefix: string): Promise<string[]> {
    try {
      const segments = storageKeySegments(prefix, true);
      const directory = path.resolve(this.root, ...segments);
      let entries: Dirent[];
      try {
        entries = await fs.readdir(directory, { withFileTypes: true });
      } catch (error) {
        if (errorCode(error) === "ENOENT" || errorCode(error) === "ENOTDIR") return [];
        throw error;
      }
      return entries
        .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
        .map((entry) => entry.name)
        .sort();
    } catch (error) {
      throw wrapLocalError(error, "列出");
    }
  }

  async delete(key: string): Promise<void> {
    const filePath = this.resolveKey(key);
    try {
      await fs.unlink(filePath);
    } catch (error) {
      if (errorCode(error) === "ENOENT") return;
      throw wrapLocalError(error, "删除");
    }
  }

  async deletePrefix(prefix: string): Promise<number> {
    if (!prefix || !prefix.endsWith("/")) {
      throw new SnapVaultError("BAD_TARGET_CONFIG", "删除目录前缀必须非空并以 / 结尾。");
    }
    try {
      const files = await this.list(prefix);
      const directory = this.resolveKey(prefix, true);
      if (directory === this.root) {
        throw new SnapVaultError("BAD_TARGET_CONFIG", "拒绝对备份目标根目录执行递归删除。");
      }
      await fs.rm(directory, { recursive: true, force: true });
      return files.length;
    } catch (error) {
      throw wrapLocalError(error, "删除");
    }
  }
}
