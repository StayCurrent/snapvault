import type { TargetConfig } from "../core/types";

export interface PutOptions {
  /** Refuse to replace an existing object. Used for unique manifest and marker writes. */
  forbidOverwrite?: boolean;
}

export interface StoredObjectInfo {
  key: string;
  size: number;
  lastModified?: string;
  etag?: string;
}

/**
 * Minimal object storage contract. Keys are relative to the target root and
 * always use forward slashes. Targets own no backup semantics.
 */
export interface StorageTarget {
  readonly kind: "local" | "oss";
  /** Redacted, human-readable description safe to show in the UI and logs. */
  readonly description: string;
  testConnection(): Promise<void>;
  put(key: string, data: Uint8Array, options?: PutOptions): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  /** Returns null when the object does not exist. */
  head(key: string): Promise<StoredObjectInfo | null>;
  putIfAbsent(key: string, data: Uint8Array): Promise<boolean>;
  list(prefix: string): Promise<StoredObjectInfo[]>;
  /** Immediate child directory names below a prefix (used for backup-set discovery). */
  listDirs(prefix: string): Promise<string[]>;
  delete(key: string): Promise<void>;
  /** Delete every object below a non-empty directory prefix; used for owned readable folders. */
  deletePrefix(prefix: string): Promise<number>;
}

export interface TargetProvider {
  createTarget(config: TargetConfig): StorageTarget;
}
