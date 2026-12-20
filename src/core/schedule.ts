import type { BackupMode, BackupPlan, PlanRuntimeState, TimeSpan } from "./types";

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export function durationToMs(span: TimeSpan): number {
  return Math.max(1, Math.round(span.value)) * (span.unit === "day" ? DAY_MS : span.unit === "hour" ? HOUR_MS : MINUTE_MS);
}

export function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** 1m, 5m, 15m, then at most once an hour. */
export function retryDelayMs(consecutiveFailures: number): number {
  const table = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];
  const index = Math.max(0, Math.min(table.length - 1, consecutiveFailures - 1));
  return table[index] ?? 60 * 60_000;
}

export function nextRetryAt(now: Date, consecutiveFailures: number): string {
  return new Date(now.getTime() + retryDelayMs(Math.max(1, consecutiveFailures))).toISOString();
}

/**
 * Saving/editing a plan never auto-runs it immediately:
 * - interval mode uses one full period as grace (first due = anchor + period);
 * - startup-catchup mode uses the startup delay as grace for same-session saves.
 */
export function postSaveGraceMs(plan: BackupPlan): number {
  if (plan.schedule.fullMode === "interval") return durationToMs(plan.schedule.fullEvery);
  return Math.max(1_000, plan.schedule.startupDelaySeconds * 1000);
}

/**
 * In startup-catchup mode only, returns how long after a new app start a due
 * full backup should run. Interval-mode plans are handled on their fixed grid.
 */
export function startupCatchupDelayMs(plan: BackupPlan): number | undefined {
  if (!plan.enabled || plan.schedule.fullMode !== "startup-catchup") return undefined;
  return Math.max(1, Math.min(86_400, plan.schedule.startupDelaySeconds)) * 1000;
}

/** Fixed-grid next full due time for interval mode, or undefined if not applicable. */
export function nextIntervalFullAt(plan: BackupPlan, runtime: PlanRuntimeState | undefined): number | undefined {
  if (plan.schedule.fullMode !== "interval") return undefined;
  const anchor = runtime?.scheduleAnchorAt ? Date.parse(runtime.scheduleAnchorAt) : Number.NaN;
  if (!Number.isFinite(anchor)) return undefined;
  const interval = durationToMs(plan.schedule.fullEvery);
  const lastFull = runtime?.lastFullSuccessAt ? Date.parse(runtime.lastFullSuccessAt) : Number.NaN;
  const slot = Number.isFinite(lastFull)
    ? Math.max(1, Math.floor((lastFull - anchor) / interval) + 1)
    : 1;
  return anchor + slot * interval;
}

/** First incremental grid slot strictly after the latest success and anchored to the last full. */
export function nextIncrementalDueAt(plan: BackupPlan, runtime: PlanRuntimeState | undefined): number | undefined {
  if (plan.schedule.strategy !== "full-and-incremental" || !plan.schedule.incrementalEvery) return undefined;
  const lastFull = runtime?.lastFullSuccessAt ? Date.parse(runtime.lastFullSuccessAt) : Number.NaN;
  if (!Number.isFinite(lastFull)) return undefined;
  const incremental = durationToMs(plan.schedule.incrementalEvery);
  const lastSuccess = runtime?.lastSuccessAt ? Date.parse(runtime.lastSuccessAt) : Number.NaN;
  const completedSlots = Number.isFinite(lastSuccess) && lastSuccess >= lastFull
    ? Math.floor((lastSuccess - lastFull) / incremental)
    : 0;
  return lastFull + (completedSlots + 1) * incremental;
}

/**
 * Decide whether a plan is due on a normal scheduler tick or after launch.
 * Startup-catchup full backups are triggered by the in-memory startup map
 * instead; this function still schedules hybrid incrementals after their full.
 */
export function chooseDueMode(
  plan: BackupPlan,
  runtime: PlanRuntimeState | undefined,
  now: Date,
): BackupMode | null {
  if (!plan.enabled) return null;
  if (runtime?.nextRetryAt) {
    const retryAt = Date.parse(runtime.nextRetryAt);
    if (Number.isFinite(retryAt) && now.getTime() < retryAt) return null;
  }
  if (runtime?.firstBackupAfter) {
    const firstAllowed = Date.parse(runtime.firstBackupAfter);
    if (Number.isFinite(firstAllowed) && now.getTime() < firstAllowed) return null;
  }
  if (plan.schedule.fullMode === "interval") {
    const nextFull = nextIntervalFullAt(plan, runtime);
    if (nextFull === undefined) {
      if (!runtime?.lastFullSuccessAt) return "full";
    } else if (now.getTime() >= nextFull) {
      return "full";
    }
  }
  if (plan.schedule.strategy === "full-only") return null;
  const nextIncremental = nextIncrementalDueAt(plan, runtime);
  if (nextIncremental !== undefined && now.getTime() >= nextIncremental) return "incremental";
  return null;
}

export function nextScheduledAt(
  plan: BackupPlan,
  runtime: PlanRuntimeState | undefined,
): Date | undefined {
  if (!plan.enabled) return undefined;
  if (runtime?.nextRetryAt && runtime.lastError) return new Date(runtime.nextRetryAt);
  const candidates: number[] = [];
  const nextFull = nextIntervalFullAt(plan, runtime);
  const nextIncremental = nextIncrementalDueAt(plan, runtime);
  if (nextFull !== undefined) candidates.push(nextFull);
  if (nextIncremental !== undefined) candidates.push(nextIncremental);
  if (candidates.length === 0) return undefined;
  let next = Math.min(...candidates);
  const grace = runtime?.firstBackupAfter ? Date.parse(runtime.firstBackupAfter) : Number.NaN;
  if (Number.isFinite(grace)) next = Math.max(next, grace);
  return new Date(next);
}
