export type SnapVaultErrorCode =
  | "ABORTED"
  | "ALREADY_RUNNING"
  | "BAD_DESTINATION"
  | "BAD_MANIFEST"
  | "BAD_SET_ID"
  | "BAD_TARGET_CONFIG"
  | "CONSISTENCY"
  | "CORRUPT_OBJECT"
  | "CREDENTIALS_MISSING"
  | "FILE_CHANGED"
  | "INTEGRITY"
  | "INVALID_PLAN"
  | "INVALID_RESTORE_PATH"
  | "OBJECT_MISSING"
  | "OSS_AUTH"
  | "OSS_BUCKET_NOT_FOUND"
  | "OSS_FORBIDDEN"
  | "OSS_HTTP"
  | "OSS_NETWORK"
  | "OSS_NOT_FOUND"
  | "OSS_PRECONDITION"
  | "OSS_RATE_LIMIT"
  | "OSS_RESPONSE"
  | "OSS_SERVER"
  | "OSS_SIGNATURE"
  | "SOURCE_READ"
  | "TARGET_ACCESS"
  | "TARGET_CONFLICT"
  | "TARGET_NOT_FOUND"
  | "TARGET_READ_ONLY"
  | "UNSTABLE_FILE"
  | "UNSUPPORTED"
  | "VERIFICATION_FAILED";

export class SnapVaultError extends Error {
  readonly code: SnapVaultErrorCode;
  readonly details?: Record<string, unknown>;
  readonly cause?: unknown;

  constructor(
    code: SnapVaultErrorCode,
    message: string,
    options?: { details?: Record<string, unknown>; cause?: unknown },
  ) {
    super(message);
    this.name = "SnapVaultError";
    this.code = code;
    this.details = options?.details;
    this.cause = options?.cause;
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof SnapVaultError && error.code === "ABORTED";
}

export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new SnapVaultError("ABORTED", "操作已取消。");
  }
}

export function describeError(error: unknown): string {
  if (error instanceof SnapVaultError) return error.message;
  if (error instanceof Error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOSPC") return "磁盘空间不足，写入没有完成。";
    if (code === "EACCES" || code === "EPERM") return "没有权限访问指定位置。";
    if (code === "ENOENT") return "指定的文件或文件夹不存在。";
    if (code === "EROFS") return "目标位置是只读的。";
    if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "无法连接目标服务器，请检查网络或地址。";
    if (error.name === "AbortError") return "操作已取消。";
    return error.message || "发生未知错误。";
  }
  return typeof error === "string" && error ? error : "发生未知错误。";
}

export function errorCode(error: unknown): string | undefined {
  if (error instanceof SnapVaultError) return error.code;
  return (error as NodeJS.ErrnoException | undefined)?.code;
}
