export type TargetKind = "local" | "oss";
export type BackupMode = "full" | "incremental";
export type BackupProfile = "notes" | "notes-and-settings";
/**
 * Per-backup browsable folders in addition to the authoritative checksummed
 * object store. "markdown"/"all" publish a complete source tree for every
 * recovery point. "delta-markdown"/"delta-all" publish only added/modified
 * files in incremental folders (full folders remain complete). "off" publishes
 * no folder.
 */
export type ReadableBackupMode = "off" | "markdown" | "all" | "delta-markdown" | "delta-all";
/** How a plan schedules automatic backups. */
export type BackupStrategy = "full-only" | "full-and-incremental";
export type TimeUnit = "minute" | "hour" | "day";
export interface TimeSpan {
  value: number;
  unit: TimeUnit;
}
/**
 * interval: full backups recur on a grid anchored at the plan's first start.
 * startup-catchup: at each Obsidian start, if the interval since the last full
 * has elapsed, run one full backup after startupDelaySeconds.
 */
export type FullScheduleMode = "interval" | "startup-catchup";
export type UiLanguage = "zh" | "en";

export interface LocalTargetConfig {
  kind: "local";
  path: string;
}

export interface OssTargetConfig {
  kind: "oss";
  /** Object-storage protocol driver. Missing means existing Alibaba OSS plans. */
  provider?: "aliyun" | "s3";
  region: string;
  bucket: string;
  /** Optional prefix inside the bucket, normalized without leading/trailing slash. */
  prefix: string;
  /** Optional custom OSS endpoint origin, e.g. https://oss-cn-hangzhou.aliyuncs.com */
  endpoint?: string;
}

export type TargetConfig = LocalTargetConfig | OssTargetConfig;

export interface BackupSchedule {
  strategy: BackupStrategy;
  fullMode: FullScheduleMode;
  /** Full backup period; units are minute/hour/day. */
  fullEvery: TimeSpan;
  /** For startup-catchup: delay after startup before the one-shot full. */
  startupDelaySeconds: number;
  /** Hybrid strategy only: incremental cadence anchored to each successful full. */
  incrementalEvery?: TimeSpan;
}

export interface RetentionConfig {
  days: number;
  minPoints: number;
  /** Unreferenced objects remain recoverable for this many days before physical deletion. */
  graceDays: number;
}

export interface BackupPlan {
  id: string;
  name: string;
  enabled: boolean;
  target: TargetConfig;
  profile: BackupProfile;
  readableBackups: ReadableBackupMode;
  schedule: BackupSchedule;
  retention: RetentionConfig;
  createdAt: string;
  updatedAt: string;
}

export interface SnapVaultSettings {
  version: 1;
  plans: BackupPlan[];
  language: UiLanguage;
}

export interface SnapshotFileEntry {
  path: string;
  type: "file";
  /** SHA-256 of the exact bytes, also the content-addressed object name. */
  hash: string;
  size: number;
  /** Truncated to integer milliseconds for stable incremental comparisons. */
  mtimeMs: number;
}

export interface SnapshotStats {
  added: number;
  modified: number;
  deleted: number;
  unchanged: number;
  uploadedObjects: number;
  uploadedBytes: number;
  reusedObjects: number;
}

export interface SnapshotManifest {
  format: "snapvault-snapshot";
  version: 1;
  id: string;
  backupSetId: string;
  mode: BackupMode;
  createdAt: string;
  /** User-facing folder name: local timestamp with milliseconds + backup type. */
  backupFolderName: string;
  deviceId: string;
  deviceName: string;
  profile: BackupProfile;
  previousSnapshotId?: string;
  files: SnapshotFileEntry[];
  directories: string[];
  totalBytes: number;
  warnings: string[];
  stats: Omit<SnapshotStats, "uploadedObjects" | "uploadedBytes" | "reusedObjects">;
  checksum: string;
}

/** Stored separately from the manifest because upload statistics do not change snapshot identity. */
export interface SnapshotRunStats {
  uploadedObjects: number;
  uploadedBytes: number;
  reusedObjects: number;
}

export interface SetMarker {
  format: "snapvault-set";
  version: 1;
  backupSetId: string;
  createdAt: string;
  deviceName?: string;
}

export interface OssCredential {
  accessKeyId: string;
  accessKeySecret: string;
  securityToken?: string;
}

export interface PlanRuntimeState {
  backupSetId: string;
  /** New plans wait until this time before an automatic first backup may start. */
  firstBackupAfter?: string;
  /** Internal migration marker: v2 means saving a plan applies the post-save grace once. */
  saveGraceVersion?: number;
  /** Fixed anchor for interval-mode full backups (first startup/save of the schedule). */
  scheduleAnchorAt?: string;
  /** One-time migration marker for the v0.6 duration/full-mode scheduler. */
  scheduleModelVersion?: number;
  lastSuccessAt?: string;
  lastSuccessMode?: BackupMode;
  lastFullSuccessAt?: string;
  lastSnapshotId?: string;
  lastAttemptAt?: string;
  lastAttemptMode?: BackupMode;
  /** Persisted while a backup is being prepared/uploaded; cleared at commit or rollback. */
  activeBackup?: { mode: BackupMode; startedAt: string; trigger: "manual" | "schedule" };
  /** Last attempt ended before a recovery point was committed. Cleared by the next success. */
  lastIncompleteAt?: string;
  lastIncompleteMode?: BackupMode;
  lastIncompleteReason?: "user-cancelled" | "interrupted" | "failed";
  lastIncompleteRolledBackObjects?: number;
  lastError?: string;
  lastErrorCode?: string;
  consecutiveFailures: number;
  nextRetryAt?: string;
  lastDurationMs?: number;
  lastUploadedObjects?: number;
  lastUploadedBytes?: number;
  lastVerifiedAt?: string;
  lastVerifyOk?: boolean;
  lastVerifiedSnapshotId?: string;
  lastVerifySummary?: string;
  lastCleanupAt?: string;
  lastCleanupError?: string;
  /** Recovery points waiting out the trash grace period after removal from the active timeline. */
  lastCleanupPendingTrash?: number;
  /** Unique objects waiting for the GC grace period to finish. */
  lastCleanupPendingGc?: number;
  /** Bytes in objects waiting for GC; they are not free space yet. */
  lastCleanupPendingGcBytes?: number;
  lastReadableAt?: string;
  lastReadableFolder?: string;
  lastReadableFiles?: number;
  /** The latest backup had no eligible added/modified files to publish. */
  lastReadableEmpty?: boolean;
  lastReadableError?: string;
}

export interface LocalDeviceState {
  version: 1;
  deviceId: string;
  deviceName: string;
  vaultPath: string;
  createdAt: string;
  plans: Record<string, PlanRuntimeState>;
}

export type BackupPhase =
  | "preparing"
  | "scanning"
  | "uploading"
  | "sealing"
  | "publishing"
  | "cleaning"
  | "verifying"
  | "restoring"
  | "done";

export interface BackupProgress {
  phase: BackupPhase;
  processed?: number;
  total?: number;
  currentPath?: string;
  uploadedObjects?: number;
  uploadedBytes?: number;
}

export interface BackupRunResult {
  manifest: SnapshotManifest;
  runStats: SnapshotRunStats;
  readableBackups?: ReadableBackupResult;
  readableBackupsError?: string;
  cleanup?: CleanupResult;
  cleanupError?: string;
}

export interface ReadableBackupResult {
  mode: Exclude<ReadableBackupMode, "off">;
  snapshotId: string;
  folderName: string;
  /** False when there were no eligible files to publish (for example an unchanged delta incremental). */
  folderCreated: boolean;
  files: number;
  uploadedFiles: number;
  totalBytes: number;
  createdAt: string;
}

export interface CleanupResult {
  removedSnapshotIds: string[];
  retainedSnapshotIds: string[];
  deletedObjectHashes: string[];
  pendingGcHashes: string[];
  freedBytes: number;
  removedReadableFolders: string[];
  /** Trash manifests still inside the trash grace period (or just moved there). */
  pendingTrashSnapshots: number;
  /** Bytes still occupied by objects awaiting the GC grace period. */
  pendingGcBytes: number;
  /** Trash manifests physically deleted by this cleanup. */
  purgedTrashSnapshots: number;
}

export interface VerificationResult {
  snapshotId: string;
  ok: boolean;
  checkedObjects: number;
  checkedFiles: number;
  missingObjects: string[];
  corruptObjects: string[];
  errors: string[];
}

export interface RestoreResult {
  snapshotId: string;
  destination: string;
  restoredFiles: number;
  restoredBytes: number;
  restoredDirectories: number;
  skippedFiles: number;
}
