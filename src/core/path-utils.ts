import path from "node:path";
import { SnapVaultError } from "./errors";

/** True for Windows UNC shares (\\server\share\folder) or POSIX UNC-style //server/share paths. */
export function isMountedNetworkPath(value: string): boolean {
  return /^\\\\[^\\/\s]+\\[^\\/\s]+/.test(value) || /^\/\/[^/\s]+\/[^/\s]+/.test(value);
}

export function storageKeySegments(key: string, allowTrailingSlash = false): string[] {
  if (key === "") return [];
  if (key.includes("\\") || key.includes("\0")) {
    throw new SnapVaultError("BAD_TARGET_CONFIG", "备份目标中的对象路径不合法。");
  }
  const normalized = allowTrailingSlash ? key.replace(/\/+$/, "") : key;
  if (normalized === "") return [];
  const segments = normalized.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new SnapVaultError("BAD_TARGET_CONFIG", "备份目标中的对象路径不合法。");
  }
  return segments;
}

/** Validate a vault-relative path from a manifest before ever joining it to a real path. */
export function validateVaultRelativePath(relative: string): string[] {
  if (!relative || relative.length > 4096 || relative.includes("\0") || relative.includes("\\")) {
    throw new SnapVaultError("INVALID_RESTORE_PATH", `备份中存在不安全的相对路径：${relative.slice(0, 120)}`);
  }
  if (relative.startsWith("/") || relative.endsWith("/")) {
    throw new SnapVaultError("INVALID_RESTORE_PATH", `备份中存在不安全的相对路径：${relative.slice(0, 120)}`);
  }
  const segments = relative.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new SnapVaultError("INVALID_RESTORE_PATH", `备份中存在不安全的相对路径：${relative.slice(0, 120)}`);
  }
  return segments;
}

export function pathIsInsideOrEqual(parent: string, candidate: string): boolean {
  const parentResolved = path.resolve(parent);
  const candidateResolved = path.resolve(candidate);
  const relative = path.relative(parentResolved, candidateResolved);
  if (relative === "") return true;
  if (process.platform === "win32") {
    const lowerParent = parentResolved.toLowerCase();
    const lowerCandidate = candidateResolved.toLowerCase();
    const rel = path.relative(lowerParent, lowerCandidate);
    return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
  }
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

export function assertDisjointVaultAndTarget(vaultPath: string, targetPath: string): void {
  const vault = path.resolve(vaultPath);
  const target = path.resolve(targetPath);
  if (pathIsInsideOrEqual(vault, target) || pathIsInsideOrEqual(target, vault)) {
    throw new SnapVaultError(
      "BAD_TARGET_CONFIG",
      "备份目标不能位于知识库内部，也不能包含知识库。请选择一个独立文件夹。",
    );
  }
}

const OSS_BUCKET_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const OSS_REGION_RE = /^[a-z0-9][a-z0-9-]{1,46}$/;

export function validateBucketName(bucket: string): string {
  const value = bucket.trim();
  if (!OSS_BUCKET_RE.test(value) || value.includes("--")) {
    throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS Bucket 名称格式不正确。");
  }
  return value;
}

export function validateOssRegion(region: string): string {
  const value = region.trim().replace(/^oss-/, "");
  if (!OSS_REGION_RE.test(value)) {
    throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS 地域格式不正确，例如 cn-hangzhou。");
  }
  return value;
}

/** A prefix inside the user's bucket. Empty means the bucket root. */
export function sanitizeOssPrefix(prefix: string | undefined): string {
  const raw = (prefix ?? "").trim();
  if (!raw || raw === "/") return "";
  if (raw.includes("\\") || raw.includes("\0")) {
    throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS 前缀中包含不支持的字符。");
  }
  const trimmed = raw.replace(/^\/+|\/+$/g, "");
  if (trimmed === "") return "";
  const segments = trimmed.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS 前缀不能包含空路径、. 或 ..。");
  }
  return segments.join("/");
}

export function normalizeSlashes(value: string): string {
  return value.replaceAll("\\", "/");
}
