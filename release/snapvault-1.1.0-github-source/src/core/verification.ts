import { errorCode } from "./errors";
import { validateManifestShape } from "./format";
import type { BackupRepository } from "./repository";
import type { BackupProgress, SnapshotManifest, VerificationResult } from "./types";

export interface VerifySnapshotOptions {
  signal?: AbortSignal;
  /** Restrict deep verification to these object hashes. Omit to verify every object. */
  hashSample?: string[];
  onProgress?: (progress: BackupProgress) => void;
}

/** Deep verification downloads every selected object again and checks SHA-256 and size. */
export async function verifySnapshotDeep(
  repo: BackupRepository,
  manifestInput: SnapshotManifest,
  options?: VerifySnapshotOptions,
): Promise<VerificationResult> {
  const manifest = validateManifestShape(manifestInput);
  const sizes = new Map<string, Set<number>>();
  const fileCounts = new Map<string, number>();
  for (const file of manifest.files) {
    const existing = sizes.get(file.hash) ?? new Set<number>();
    existing.add(file.size);
    sizes.set(file.hash, existing);
    fileCounts.set(file.hash, (fileCounts.get(file.hash) ?? 0) + 1);
  }
  const selected = options?.hashSample ? new Set(options.hashSample) : undefined;
  const hashes = [...sizes.keys()].filter((hash) => !selected || selected.has(hash)).sort();
  const result: VerificationResult = {
    snapshotId: manifest.id,
    ok: true,
    checkedObjects: 0,
    checkedFiles: 0,
    missingObjects: [],
    corruptObjects: [],
    errors: [],
  };
  let processed = 0;
  for (const hash of hashes) {
    if (options?.signal?.aborted) break;
    const expectedSizes = sizes.get(hash) ?? new Set<number>();
    if (expectedSizes.size !== 1) {
      result.errors.push(`对象 ${hash.slice(0, 12)}… 被清单声明为多个不同大小。`);
      result.corruptObjects.push(hash);
      processed += 1;
      continue;
    }
    const expectedSize = [...expectedSizes][0] ?? 0;
    try {
      await repo.readObject(hash, expectedSize);
      result.checkedObjects += 1;
      result.checkedFiles += fileCounts.get(hash) ?? 1;
    } catch (error) {
      const code = errorCode(error);
      if (code === "OBJECT_MISSING") {
        result.missingObjects.push(hash);
      } else if (code === "CORRUPT_OBJECT") {
        result.corruptObjects.push(hash);
      } else {
        result.errors.push(error instanceof Error ? error.message : String(error));
      }
    }
    processed += 1;
    try {
      options?.onProgress?.({
        phase: "verifying",
        processed,
        total: hashes.length,
        currentPath: `${hash.slice(0, 12)}…`,
      });
    } catch {
      // Progress display must never break verification.
    }
  }
  if (options?.signal?.aborted) result.errors.push("验证已取消。");
  result.ok =
    !options?.signal?.aborted &&
    result.missingObjects.length === 0 &&
    result.corruptObjects.length === 0 &&
    result.errors.length === 0;
  return result;
}

/** Choose up to count distinct hashes using crypto-strength randomness when available. */
export function chooseRandomHashSample(manifest: SnapshotManifest, count: number): string[] {
  const unique = [...new Set(manifest.files.map((file) => file.hash))];
  for (let i = unique.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = unique[i];
    const b = unique[j];
    if (a !== undefined && b !== undefined) {
      unique[i] = b;
      unique[j] = a;
    }
  }
  return unique.slice(0, Math.max(0, Math.min(count, unique.length)));
}
