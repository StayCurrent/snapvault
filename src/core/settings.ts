import path from "node:path";
import { derivePlanId } from "./codec";
import { SnapVaultError } from "./errors";
import { PLAN_ID_RE, formatDateYmd } from "./format";
import {
  sanitizeOssPrefix,
  validateBucketName,
  validateOssRegion,
} from "./path-utils";
import { validateRetentionConfig } from "./retention";
import type {
  BackupPlan,
  BackupProfile,
  BackupSchedule,
  BackupStrategy,
  FullScheduleMode,
  ReadableBackupMode,
  RetentionConfig,
  TargetConfig,
  TimeSpan,
  TimeUnit,
  SnapVaultSettings,
} from "./types";

export const DEFAULT_RETENTION: RetentionConfig = { days: 30, minPoints: 3, graceDays: 7 };

export const DEFAULT_SETTINGS: SnapVaultSettings = { version: 1, plans: [], language: "zh" };

/** Default plan name: 知识库备份 + today's compact local date, e.g. 知识库备份 20261219. */
export function defaultPlanName(now: Date = new Date()): string {
  return `知识库备份 ${formatDateYmd(now)}`;
}

export function isBackupProfile(value: unknown): value is BackupProfile {
  return value === "notes" || value === "notes-and-settings";
}

export function isReadableBackupMode(value: unknown): value is ReadableBackupMode {
  return (
    value === "off" ||
    value === "markdown" ||
    value === "all" ||
    value === "delta-markdown" ||
    value === "delta-all"
  );
}

export function isBackupStrategy(value: unknown): value is BackupStrategy {
  return value === "full-only" || value === "full-and-incremental";
}

export function isFullScheduleMode(value: unknown): value is FullScheduleMode {
  return value === "interval" || value === "startup-catchup";
}

export function isTimeUnit(value: unknown): value is TimeUnit {
  return value === "minute" || value === "hour" || value === "day";
}

export function validateTimeSpan(value: unknown, label: string): TimeSpan {
  if (!value || typeof value !== "object") throw new SnapVaultError("INVALID_PLAN", `${label}设置无效。`);
  const span = value as Partial<TimeSpan>;
  if (!isTimeUnit(span.unit)) throw new SnapVaultError("INVALID_PLAN", `${label}的单位应为天、小时或分钟。`);
  const amount = Number(span.value);
  if (!Number.isInteger(amount) || amount < 1) throw new SnapVaultError("INVALID_PLAN", `${label}应为正整数。`);
  const ms = amount * (span.unit === "day" ? 86_400_000 : span.unit === "hour" ? 3_600_000 : 60_000);
  if (ms > 3650 * 86_400_000) throw new SnapVaultError("INVALID_PLAN", `${label}不能超过 3650 天。`);
  return { value: amount, unit: span.unit };
}

export function defaultBackupSchedule(): BackupSchedule {
  return {
    strategy: "full-and-incremental",
    fullMode: "startup-catchup",
    fullEvery: { value: 1, unit: "day" },
    startupDelaySeconds: 10,
    incrementalEvery: { value: 30, unit: "minute" },
  };
}

export function validateTargetConfig(config: TargetConfig): TargetConfig {
  if (config.kind === "local") {
    const value = config.path.trim();
    if (!value || !path.isAbsolute(value)) {
      throw new SnapVaultError("BAD_TARGET_CONFIG", "备份到的目标文件夹必须是绝对路径。");
    }
    return { kind: "local", path: path.resolve(value) };
  }
  if (config.kind === "oss") {
    const region = validateOssRegion(config.region);
    const bucket = validateBucketName(config.bucket);
    const prefix = sanitizeOssPrefix(config.prefix);
    let endpoint: string | undefined;
    if (config.endpoint && config.endpoint.trim()) {
      endpoint = config.endpoint.trim();
      let parsed: URL;
      try {
        parsed = new URL(endpoint);
      } catch (error) {
        throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS Endpoint 不是有效的网址。", { cause: error });
      }
      if (parsed.protocol !== "https:") {
        throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS Endpoint 必须使用 HTTPS。");
      }
      if (parsed.username || parsed.password || parsed.search || parsed.hash || (parsed.pathname !== "/" && parsed.pathname !== "")) {
        throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS Endpoint 只应包含协议和主机名。");
      }
    }
    return {
      kind: "oss",
      region,
      bucket,
      prefix,
      ...(endpoint ? { endpoint } : {}),
    };
  }
  throw new SnapVaultError("BAD_TARGET_CONFIG", "不支持的备份目标类型。");
}

export function validateBackupPlan(plan: BackupPlan): BackupPlan {
  if (!plan || typeof plan !== "object") throw new SnapVaultError("INVALID_PLAN", "备份计划无效。");
  if (!PLAN_ID_RE.test(plan.id)) throw new SnapVaultError("INVALID_PLAN", "备份计划标识无效。");
  const name = typeof plan.name === "string" ? plan.name.trim() : "";
  if (!name || name.length > 80) throw new SnapVaultError("INVALID_PLAN", "备份计划名称应为 1 到 80 个字符。");
  if (!isBackupProfile(plan.profile)) throw new SnapVaultError("INVALID_PLAN", "备份范围无效。");
  // Migrate the earlier 0.2 field name without keeping it in the normalized plan.
  const legacy = plan as BackupPlan & { readableMirror?: unknown };
  const readableMode = plan.readableBackups ?? legacy.readableMirror ?? "markdown";
  if (!isReadableBackupMode(readableMode)) {
    throw new SnapVaultError("INVALID_PLAN", "可读备份文件夹设置无效。");
  }
  if (typeof plan.enabled !== "boolean" || !plan.schedule || typeof plan.schedule !== "object") {
    throw new SnapVaultError("INVALID_PLAN", "备份计划的启用设置无效。");
  }
  const rawSchedule = plan.schedule as Partial<BackupSchedule> & {
    dailyFull?: boolean;
    incrementalMinutes?: number;
    fullEveryDays?: number;
    runFullOnStartup?: boolean;
  };
  const strategy = rawSchedule.strategy ?? "full-and-incremental";
  if (!isBackupStrategy(strategy)) throw new SnapVaultError("INVALID_PLAN", "备份策略无效。");
  const startupDelaySeconds = Number(rawSchedule.startupDelaySeconds ?? 10);
  if (!Number.isInteger(startupDelaySeconds) || startupDelaySeconds < 1 || startupDelaySeconds > 86_400) {
    throw new SnapVaultError("INVALID_PLAN", "启动后延迟秒数应为 1 到 86400 之间的整数。");
  }
  let fullMode: FullScheduleMode;
  if (rawSchedule.fullMode !== undefined) {
    if (!isFullScheduleMode(rawSchedule.fullMode)) throw new SnapVaultError("INVALID_PLAN", "全量备份方式无效。");
    fullMode = rawSchedule.fullMode;
  } else if (
    rawSchedule.runFullOnStartup === true ||
    (strategy === "full-and-incremental" && rawSchedule.dailyFull === true)
  ) {
    // Migration from 0.5's daily full / startup-full flags.
    fullMode = "startup-catchup";
  } else {
    fullMode = "interval";
  }
  const fullEvery: TimeSpan = rawSchedule.fullEvery
    ? validateTimeSpan(rawSchedule.fullEvery, "全量备份间隔")
    : { value: Number(rawSchedule.fullEveryDays ?? 1), unit: "day" };
  validateTimeSpan(fullEvery, "全量备份间隔");
  const fullMs = fullEvery.value * (fullEvery.unit === "day" ? 86_400_000 : fullEvery.unit === "hour" ? 3_600_000 : 60_000);
  let incrementalEvery: TimeSpan | undefined;
  if (strategy === "full-and-incremental") {
    if (rawSchedule.incrementalEvery) {
      incrementalEvery = validateTimeSpan(rawSchedule.incrementalEvery, "定时增量间隔");
    } else {
      const legacyMinutes = Number(rawSchedule.incrementalMinutes ?? 30);
      if (!Number.isFinite(legacyMinutes) || legacyMinutes < 1) {
        throw new SnapVaultError("INVALID_PLAN", "定时增量间隔应为正整数。");
      }
      incrementalEvery = { value: Math.round(legacyMinutes), unit: "minute" };
    }
    const incrementalMs =
      incrementalEvery.value * (incrementalEvery.unit === "day" ? 86_400_000 : incrementalEvery.unit === "hour" ? 3_600_000 : 60_000);
    if (incrementalMs > fullMs) {
      throw new SnapVaultError("INVALID_PLAN", "定时增量间隔不能超过全量备份的设定间隔。");
    }
  }
  const retention = validateRetentionConfig(plan.retention);
  if (Number.isNaN(Date.parse(plan.createdAt)) || Number.isNaN(Date.parse(plan.updatedAt))) {
    throw new SnapVaultError("INVALID_PLAN", "备份计划的时间字段无效。");
  }
  return {
    id: plan.id,
    name,
    enabled: plan.enabled,
    target: validateTargetConfig(plan.target),
    profile: plan.profile,
    readableBackups: readableMode,
    schedule: {
      strategy,
      fullMode,
      fullEvery,
      startupDelaySeconds,
      ...(incrementalEvery ? { incrementalEvery } : {}),
    },
    retention,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  };
}

export interface NewPlanInput {
  name: string;
  target: TargetConfig;
  profile: BackupProfile;
  /** Defaults to "markdown": a browsable copy of .md source files, in addition to the versioned snapshot. */
  readableBackups?: ReadableBackupMode;
  /** Preferred new schedule object. Legacy fields below are accepted for older callers/tests. */
  schedule?: Partial<BackupSchedule>;
  strategy?: BackupStrategy;
  fullMode?: FullScheduleMode;
  fullEvery?: TimeSpan;
  incrementalEvery?: TimeSpan;
  startupDelaySeconds?: number;
  /** @deprecated use fullEvery + startupDelaySeconds / incrementalEvery */
  incrementalMinutes?: number;
  /** @deprecated use fullMode */
  dailyFull?: boolean;
  /** @deprecated use fullEvery */
  fullEveryDays?: number;
  /** @deprecated use fullMode */
  runFullOnStartup?: boolean;
  retention: RetentionConfig;
  enabled?: boolean;
  now?: Date;
}

export function createBackupPlan(input: NewPlanInput): BackupPlan {
  const now = input.now ?? new Date();
  const defaults = defaultBackupSchedule();
  const legacySchedule = {
    strategy: input.strategy ?? defaults.strategy,
    fullMode:
      input.fullMode ??
      (input.runFullOnStartup === true || input.dailyFull === true
        ? "startup-catchup"
        : input.runFullOnStartup === false || input.dailyFull === false
          ? "interval"
          : defaults.fullMode),
    fullEvery: input.fullEvery ?? { value: input.fullEveryDays ?? defaults.fullEvery.value, unit: "day" as const },
    startupDelaySeconds: input.startupDelaySeconds ?? defaults.startupDelaySeconds,
    incrementalEvery:
      input.incrementalEvery ??
      (input.incrementalMinutes !== undefined
        ? { value: input.incrementalMinutes, unit: "minute" as const }
        : defaults.incrementalEvery),
  };
  return validateBackupPlan({
    id: derivePlanId(),
    name: input.name,
    enabled: input.enabled ?? true,
    target: input.target,
    profile: input.profile,
    readableBackups: input.readableBackups ?? "markdown",
    schedule: { ...legacySchedule, ...input.schedule },
    retention: input.retention,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });
}

/** Load settings defensively so a partially edited data.json cannot crash startup. */
export function normalizeLoadedSettings(raw: unknown): SnapVaultSettings {
  if (!raw || typeof raw !== "object") return { version: 1, plans: [], language: "zh" };
  const object = raw as { version?: unknown; plans?: unknown; language?: unknown };
  const language = object.language === "en" ? "en" : "zh";
  if (!Array.isArray(object.plans)) return { version: 1, plans: [], language };
  const plans: BackupPlan[] = [];
  for (const candidate of object.plans) {
    try {
      plans.push(validateBackupPlan(candidate as BackupPlan));
    } catch {
      // Invalid plans are omitted rather than allowing unsafe paths/schedules into the runner.
    }
  }
  return { version: 1, plans, language };
}

export function sameTarget(a: TargetConfig, b: TargetConfig): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "local" && b.kind === "local") {
    const left = path.resolve(a.path);
    const right = path.resolve(b.path);
    return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
  }
  if (a.kind === "oss" && b.kind === "oss") {
    return (
      a.region === b.region &&
      a.bucket === b.bucket &&
      a.prefix === b.prefix &&
      (a.endpoint ?? "") === (b.endpoint ?? "")
    );
  }
  return false;
}
