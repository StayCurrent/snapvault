import { randomHex, sha256Hex, stableStringify } from "./codec";
import { SnapVaultError } from "./errors";
import { validateVaultRelativePath } from "./path-utils";
import type {
  BackupMode,
  BackupProfile,
  SetMarker,
  SnapshotFileEntry,
  SnapshotManifest,
} from "./types";

export const SNAPSHOT_FORMAT = "snapvault-snapshot" as const;
export const SET_FORMAT = "snapvault-set" as const;
export const FORMAT_VERSION = 1 as const;
export const HASH_RE = /^[a-f0-9]{64}$/;
export const SNAPSHOT_ID_RE = /^(\d{8}T\d{9}Z)-([fi])-([a-f0-9]{8})$/;
export const SET_ID_RE = /^vs-[a-f0-9]{24}$/;
export const PLAN_ID_RE = /^plan-[a-f0-9]{16}$/;
export const BACKUP_FOLDER_RE = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{3})_(全量|增量)$/;
/**
 * Readable-folder names written by SnapVault 0.3–0.5. They are part of
 * checksummed historical manifests and must remain readable so upgrades can
 * verify old recovery points, run incrementals, restore, and expire them.
 * New folders always use the compact BACKUP_FOLDER_RE form above.
 */
export const LEGACY_BACKUP_FOLDER_RE = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})\.(\d{3})_(全量|增量)$/;

const compactTimestamp = (date: Date): string => {
  const iso = date.toISOString();
  // 2026-12-19T07:59:59.123Z -> 20261219T075959123Z
  return iso.replace(/[-:.]/g, "");
};

export function makeSnapshotId(date: Date, mode: BackupMode): string {
  return `${compactTimestamp(date)}-${mode === "full" ? "f" : "i"}-${randomHex(4)}`;
}

/**
 * Compact numeric calendar date in local time: YYYYMMDD (year, month, day),
 * matching the requested example prefix 20261219 for 19 December 2026.
 */
export function formatDateYmd(date: Date): string {
  const pad = (value: number, length = 2): string => String(value).padStart(length, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

/** Compact local date + time to seconds: YYYYMMDDHHmmss. */
export function formatDateTimeCompact(date: Date): string {
  const pad = (value: number, length = 2): string => String(value).padStart(length, "0");
  return `${formatDateYmd(date)}${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

/** Human-readable local date/time using the same compact date order: YYYYMMDD HH:mm:ss. */
export function formatLocalDateTime(date: Date): string {
  const pad = (value: number, length = 2): string => String(value).padStart(length, "0");
  return `${formatDateYmd(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * User-visible backup folder name: compact local date YYYYMMDD + time HHmmss +
 * milliseconds SSS + type, for example 20261219172820123_全量.
 * (The requested example used XX as the trailing precision placeholder; this
 * implementation keeps full milliseconds as required earlier.)
 */
export function makeBackupFolderName(date: Date, mode: BackupMode): string {
  const pad = (value: number, length = 2): string => String(value).padStart(length, "0");
  const compact = formatDateTimeCompact(date);
  return `${compact}${pad(date.getMilliseconds(), 3)}_${mode === "full" ? "全量" : "增量"}`;
}

export function isBackupFolderName(value: string): boolean {
  return BACKUP_FOLDER_RE.test(value) || LEGACY_BACKUP_FOLDER_RE.test(value);
}

export function isSnapshotId(value: string): boolean {
  return SNAPSHOT_ID_RE.test(value);
}

export function validateSnapshotId(value: string): string {
  if (!isSnapshotId(value)) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点标识格式不正确。");
  }
  return value;
}

export function snapshotIdMode(id: string): BackupMode | undefined {
  const match = SNAPSHOT_ID_RE.exec(id);
  return match?.[2] === "f" ? "full" : match?.[2] === "i" ? "incremental" : undefined;
}

export function snapshotIdTime(id: string): Date | undefined {
  const match = SNAPSHOT_ID_RE.exec(id);
  if (!match?.[1]) return undefined;
  const raw = match[1];
  const iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}T${raw.slice(9, 11)}:${raw.slice(11, 13)}:${raw.slice(13, 15)}.${raw.slice(15, 18)}Z`;
  const date = new Date(iso);
  return Number.isNaN(date.valueOf()) ? undefined : date;
}

export function validateBackupSetId(value: string): string {
  if (!SET_ID_RE.test(value)) {
    throw new SnapVaultError("BAD_SET_ID", "备份集标识格式不正确。");
  }
  return value;
}

export type UnsignedManifest = Omit<SnapshotManifest, "checksum">;

export function manifestChecksum(unsigned: UnsignedManifest | SnapshotManifest): string {
  const { checksum: _ignored, ...rest } = unsigned as SnapshotManifest;
  return sha256Hex(stableStringify(rest));
}

export function serializeManifest(manifest: SnapshotManifest): string {
  return JSON.stringify(manifest);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateManifestShape(value: unknown): SnapshotManifest {
  if (!isRecord(value)) throw new SnapVaultError("BAD_MANIFEST", "恢复点清单不是有效对象。");
  if (value.format !== SNAPSHOT_FORMAT || value.version !== FORMAT_VERSION) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的格式或版本不受支持。");
  }
  if (typeof value.id !== "string" || !isSnapshotId(value.id)) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的标识无效。");
  }
  if (typeof value.backupSetId !== "string" || !SET_ID_RE.test(value.backupSetId)) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的备份集标识无效。");
  }
  if (value.mode !== "full" && value.mode !== "incremental") {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的备份类型无效。");
  }
  if (typeof value.backupFolderName !== "string" || !isBackupFolderName(value.backupFolderName)) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单缺少有效的备份文件夹名称。");
  }
  if (
    (value.mode === "full" && !value.backupFolderName.endsWith("_全量")) ||
    (value.mode === "incremental" && !value.backupFolderName.endsWith("_增量"))
  ) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点文件夹类型与备份类型不一致。");
  }
  if (snapshotIdMode(value.id) !== value.mode) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点类型与标识不一致。");
  }
  if (typeof value.createdAt !== "string" || Number.isNaN(Date.parse(value.createdAt))) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的时间无效。");
  }
  if (typeof value.deviceId !== "string" || !value.deviceId || typeof value.deviceName !== "string") {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单缺少设备信息。");
  }
  if (value.profile !== "notes" && value.profile !== "notes-and-settings") {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的内容范围无效。");
  }
  if (value.previousSnapshotId !== undefined) {
    if (typeof value.previousSnapshotId !== "string" || !isSnapshotId(value.previousSnapshotId)) {
      throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的前驱标识无效。");
    }
  }
  if (!Array.isArray(value.files) || !Array.isArray(value.directories) || !Array.isArray(value.warnings)) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的结构不完整。");
  }
  if (!isRecord(value.stats)) throw new SnapVaultError("BAD_MANIFEST", "恢复点清单缺少统计信息。");
  for (const field of ["added", "modified", "deleted", "unchanged"]) {
    const n = value.stats[field];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) {
      throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的统计信息无效。");
    }
  }
  if (typeof value.checksum !== "string" || !HASH_RE.test(value.checksum)) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单缺少有效校验值。");
  }
  if (typeof value.totalBytes !== "number" || !Number.isSafeInteger(value.totalBytes) || value.totalBytes < 0) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的内容大小无效。");
  }
  if (!value.warnings.every((warning) => typeof warning === "string")) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的警告信息无效。");
  }

  const seenFiles = new Set<string>();
  let totalBytes = 0;
  for (const rawFile of value.files) {
    if (!isRecord(rawFile)) throw new SnapVaultError("BAD_MANIFEST", "恢复点清单中的文件条目无效。");
    if (rawFile.type !== "file" || typeof rawFile.path !== "string") {
      throw new SnapVaultError("BAD_MANIFEST", "恢复点清单中的文件条目无效。");
    }
    validateVaultRelativePath(rawFile.path);
    if (seenFiles.has(rawFile.path)) {
      throw new SnapVaultError("BAD_MANIFEST", `恢复点清单包含重复路径：${rawFile.path}`);
    }
    seenFiles.add(rawFile.path);
    if (typeof rawFile.hash !== "string" || !HASH_RE.test(rawFile.hash)) {
      throw new SnapVaultError("BAD_MANIFEST", `恢复点清单中的文件摘要无效：${rawFile.path}`);
    }
    if (typeof rawFile.size !== "number" || !Number.isSafeInteger(rawFile.size) || rawFile.size < 0) {
      throw new SnapVaultError("BAD_MANIFEST", `恢复点清单中的文件大小无效：${rawFile.path}`);
    }
    if (typeof rawFile.mtimeMs !== "number" || !Number.isFinite(rawFile.mtimeMs)) {
      throw new SnapVaultError("BAD_MANIFEST", `恢复点清单中的修改时间无效：${rawFile.path}`);
    }
    totalBytes += rawFile.size;
    if (!Number.isSafeInteger(totalBytes)) throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的总大小超出范围。");
  }
  if (totalBytes !== value.totalBytes) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的总大小与文件条目不匹配。");
  }

  const directories = new Set<string>();
  for (const directory of value.directories) {
    if (typeof directory !== "string") throw new SnapVaultError("BAD_MANIFEST", "恢复点清单的目录条目无效。");
    validateVaultRelativePath(directory);
    if (directories.has(directory)) throw new SnapVaultError("BAD_MANIFEST", `恢复点清单包含重复目录：${directory}`);
    directories.add(directory);
  }

  // A path cannot simultaneously be a file and a directory, nor a file ancestor of another file.
  for (const filePath of seenFiles) {
    if (directories.has(filePath)) {
      throw new SnapVaultError("BAD_MANIFEST", `恢复点清单中文件与目录冲突：${filePath}`);
    }
  }
  for (const filePath of seenFiles) {
    const parts = filePath.split("/");
    for (let i = 1; i < parts.length; i += 1) {
      if (seenFiles.has(parts.slice(0, i).join("/"))) {
        throw new SnapVaultError("BAD_MANIFEST", `恢复点清单包含文件路径冲突：${filePath}`);
      }
    }
  }
  for (const directory of directories) {
    const parts = directory.split("/");
    for (let i = 1; i < parts.length; i += 1) {
      if (seenFiles.has(parts.slice(0, i).join("/"))) {
        throw new SnapVaultError("BAD_MANIFEST", `恢复点清单中目录位于文件路径之下：${directory}`);
      }
    }
  }

  const manifest = value as unknown as SnapshotManifest;
  if (manifestChecksum(manifest) !== manifest.checksum) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点清单校验失败，文件可能已损坏或被修改。");
  }
  return manifest;
}

export function parseManifest(input: string | Uint8Array): SnapshotManifest {
  let parsed: unknown;
  try {
    const text = typeof input === "string" ? input : new TextDecoder().decode(input);
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    throw new SnapVaultError("BAD_MANIFEST", "无法解析恢复点清单。", { cause: error });
  }
  return validateManifestShape(parsed);
}

export function makeSetMarker(backupSetId: string, now: Date, deviceName: string): SetMarker {
  return {
    format: SET_FORMAT,
    version: FORMAT_VERSION,
    backupSetId,
    createdAt: now.toISOString(),
    deviceName,
  };
}

export function parseSetMarker(input: string | Uint8Array): SetMarker {
  let parsed: unknown;
  try {
    parsed = JSON.parse(typeof input === "string" ? input : new TextDecoder().decode(input)) as unknown;
  } catch (error) {
    throw new SnapVaultError("BAD_MANIFEST", "无法解析备份集标记。", { cause: error });
  }
  if (!isRecord(parsed) || parsed.format !== SET_FORMAT || parsed.version !== FORMAT_VERSION) {
    throw new SnapVaultError("BAD_MANIFEST", "备份集标记格式不受支持。");
  }
  if (typeof parsed.backupSetId !== "string" || !SET_ID_RE.test(parsed.backupSetId)) {
    throw new SnapVaultError("BAD_MANIFEST", "备份集标记的标识无效。");
  }
  if (typeof parsed.createdAt !== "string" || Number.isNaN(Date.parse(parsed.createdAt))) {
    throw new SnapVaultError("BAD_MANIFEST", "备份集标记的创建时间无效。");
  }
  return {
    format: SET_FORMAT,
    version: FORMAT_VERSION,
    backupSetId: parsed.backupSetId,
    createdAt: parsed.createdAt,
    ...(typeof parsed.deviceName === "string" ? { deviceName: parsed.deviceName } : {}),
  };
}

export function profileLabel(profile: BackupProfile): string {
  return profile === "notes" ? "笔记与附件" : "笔记、附件与 Obsidian 配置";
}

export function makeManifest(
  input: Omit<SnapshotManifest, "checksum">,
  files: SnapshotFileEntry[],
): SnapshotManifest {
  const unsigned: UnsignedManifest = {
    ...input,
    files: [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
  };
  return { ...unsigned, checksum: manifestChecksum(unsigned) };
}
