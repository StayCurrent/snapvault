import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deriveSetId, sha256Hex } from "../src/core/codec";
import {
  DAY_MS,
  HOUR_MS,
  MINUTE_MS,
  chooseDueMode,
  durationToMs,
  localDateKey,
  nextIncrementalDueAt,
  nextIntervalFullAt,
  nextRetryAt,
  nextScheduledAt,
  postSaveGraceMs,
  retryDelayMs,
  startupCatchupDelayMs,
} from "../src/core/schedule";
import {
  createBackupPlan,
  defaultPlanName,
  normalizeLoadedSettings,
  sameTarget,
  validateBackupPlan,
} from "../src/core/settings";
import type { BackupPlan, PlanRuntimeState } from "../src/core/types";
import { SecretCredentialStore } from "../src/platform/credential-store";
import {
  createEmptyState,
  ensureRuntimeState,
  LocalStateStore,
  vaultStateDirectory,
} from "../src/platform/local-state";
import { exists, makeTempDir, removeTempDir } from "./helpers";

function makePlan(overrides?: Partial<BackupPlan>): BackupPlan {
  const plan = createBackupPlan({
    name: "Test Plan",
    target: { kind: "local", path: "D:\\Backups\\SnapVaultTest" },
    profile: "notes",
    schedule: {
      strategy: "full-and-incremental",
      fullMode: "startup-catchup",
      fullEvery: { value: 1, unit: "day" },
      startupDelaySeconds: 10,
      incrementalEvery: { value: 30, unit: "minute" },
    },
    retention: { days: 15, minPoints: 3, graceDays: 7 },
    now: new Date("2026-12-19T08:00:00.000Z"),
  });
  return { ...plan, ...overrides };
}

describe("due-mode scheduling", () => {
  it("anchors interval-mode fulls to the first start and runs incrementals on a grid from each successful full", () => {
    const base = new Date(2026, 11, 19, 8, 0, 0);
    const plan = makePlan({
      schedule: {
        strategy: "full-and-incremental",
        fullMode: "interval",
        fullEvery: { value: 2, unit: "hour" },
        startupDelaySeconds: 10,
        incrementalEvery: { value: 30, unit: "minute" },
      },
    });
    const firstFullAt = new Date(base.getTime() + 2 * HOUR_MS);
    const runtime: PlanRuntimeState = {
      backupSetId: deriveSetId(),
      scheduleAnchorAt: base.toISOString(),
      lastSuccessAt: firstFullAt.toISOString(),
      lastSuccessMode: "full",
      lastFullSuccessAt: firstFullAt.toISOString(),
      consecutiveFailures: 0,
    };
    expect(chooseDueMode(plan, { ...runtime, lastSuccessAt: undefined, lastFullSuccessAt: undefined }, new Date(base.getTime() + HOUR_MS))).toBeNull();
    expect(chooseDueMode(plan, { ...runtime, lastSuccessAt: undefined, lastFullSuccessAt: undefined }, firstFullAt)).toBe("full");
    expect(chooseDueMode(plan, runtime, new Date(firstFullAt.getTime() + 10 * MINUTE_MS))).toBeNull();
    expect(chooseDueMode(plan, runtime, new Date(firstFullAt.getTime() + 30 * MINUTE_MS))).toBe("incremental");
    const afterFirstIncrement: PlanRuntimeState = {
      ...runtime,
      lastSuccessAt: new Date(firstFullAt.getTime() + 30 * MINUTE_MS).toISOString(),
      lastSuccessMode: "incremental",
    };
    expect(chooseDueMode(plan, afterFirstIncrement, new Date(firstFullAt.getTime() + 45 * MINUTE_MS))).toBeNull();
    expect(chooseDueMode(plan, afterFirstIncrement, new Date(firstFullAt.getTime() + 60 * MINUTE_MS))).toBe("incremental");
    // The next full is the fixed 2-hour grid slot, not "last backup + 2h".
    expect(chooseDueMode(plan, afterFirstIncrement, new Date(base.getTime() + 4 * HOUR_MS))).toBe("full");
    expect(nextIntervalFullAt(plan, afterFirstIncrement)?.valueOf()).toBe(base.getTime() + 4 * HOUR_MS);
    expect(nextIncrementalDueAt(plan, afterFirstIncrement)?.valueOf()).toBe(firstFullAt.getTime() + 60 * MINUTE_MS);
    expect(nextScheduledAt(plan, afterFirstIncrement)?.getTime()).toBe(firstFullAt.getTime() + 60 * MINUTE_MS);
    expect(localDateKey(new Date(2026, 11, 19, 23, 59, 59))).toBe("2026-12-19");
  });

  it("catches up one overdue interval full, then enforces retry backoff, pause, and clock rollback", () => {
    const plan = makePlan({
      schedule: {
        strategy: "full-and-incremental",
        fullMode: "interval",
        fullEvery: { value: 1, unit: "hour" },
        startupDelaySeconds: 10,
        incrementalEvery: { value: 15, unit: "minute" },
      },
    });
    const base = new Date(2026, 11, 19, 8, 0, 0);
    const runtime: PlanRuntimeState = {
      backupSetId: deriveSetId(),
      scheduleAnchorAt: new Date(base.getTime() - 5 * HOUR_MS).toISOString(),
      lastSuccessAt: base.toISOString(),
      lastFullSuccessAt: base.toISOString(),
      consecutiveFailures: 0,
    };
    // Many hourly slots were missed while the app was closed; ask for one full only.
    const overdueAt = new Date(base.getTime() + 4 * HOUR_MS + 15 * MINUTE_MS);
    expect(chooseDueMode(plan, runtime, overdueAt)).toBe("full");
    const caughtUp: PlanRuntimeState = {
      ...runtime,
      lastFullSuccessAt: overdueAt.toISOString(),
      lastSuccessAt: overdueAt.toISOString(),
      lastSuccessMode: "full",
    };
    expect(chooseDueMode(plan, caughtUp, new Date(overdueAt.getTime() + 10 * MINUTE_MS))).toBeNull();
    expect(chooseDueMode(plan, caughtUp, new Date(overdueAt.getTime() + 15 * MINUTE_MS))).toBe("incremental");
    expect(chooseDueMode(plan, caughtUp, new Date(overdueAt.getTime() - 60_000))).toBeNull();
    caughtUp.nextRetryAt = new Date(overdueAt.getTime() + 2 * HOUR_MS).toISOString();
    expect(chooseDueMode(plan, caughtUp, new Date(overdueAt.getTime() + 61 * MINUTE_MS))).toBeNull();
    expect(chooseDueMode(plan, caughtUp, new Date(caughtUp.nextRetryAt))).toBe("full");
    plan.enabled = false;
    expect(chooseDueMode(plan, caughtUp, new Date(base.getTime() + 10 * HOUR_MS))).toBeNull();
  });

  it("uses bounded exponential retry delays", () => {
    expect([1, 2, 3, 4, 10].map(retryDelayMs)).toEqual([60_000, 300_000, 900_000, 3_600_000, 3_600_000]);
    const now = new Date("2026-12-19T08:00:00.000Z");
    expect(nextRetryAt(now, 2)).toBe("2026-12-19T08:05:00.000Z");
  });

  it("applies post-save grace before automatic runs for both full scheduling modes", () => {
    const base = new Date(2026, 11, 19, 8, 0, 0);
    const plan = makePlan({
      schedule: {
        strategy: "full-only",
        fullMode: "interval",
        fullEvery: { value: 30, unit: "minute" },
        startupDelaySeconds: 10,
      },
    });
    const runtime: PlanRuntimeState = {
      backupSetId: deriveSetId(),
      scheduleAnchorAt: new Date(base.getTime() - 2 * HOUR_MS).toISOString(),
      lastSuccessAt: new Date(base.getTime() - 2 * HOUR_MS).toISOString(),
      lastFullSuccessAt: new Date(base.getTime() - 2 * HOUR_MS).toISOString(),
      firstBackupAfter: new Date(base.getTime() + 30 * MINUTE_MS).toISOString(),
      consecutiveFailures: 0,
    };
    expect(postSaveGraceMs(plan)).toBe(30 * MINUTE_MS);
    expect(chooseDueMode(plan, runtime, new Date(base.getTime() + 10 * MINUTE_MS))).toBeNull();
    expect(chooseDueMode(plan, runtime, new Date(base.getTime() + 30 * MINUTE_MS))).toBe("full");

    const startupPlan = makePlan({
      schedule: {
        strategy: "full-only",
        fullMode: "startup-catchup",
        fullEvery: { value: 2, unit: "hour" },
        startupDelaySeconds: 15,
      },
    });
    expect(postSaveGraceMs(startupPlan)).toBe(15_000);
    expect(startupCatchupDelayMs(startupPlan)).toBe(15_000);
    // Startup-catchup full runs are triggered only by the plugin's startup map.
    expect(chooseDueMode(startupPlan, runtime, new Date(base.getTime() + 5 * HOUR_MS))).toBeNull();
    startupPlan.enabled = false;
    expect(startupCatchupDelayMs(startupPlan)).toBeUndefined();
  });

  it("supports full-only plans with minute/hour/day units and never schedules incremental", () => {
    const base = new Date(2026, 11, 19, 8, 0, 0);
    const plan = makePlan({
      schedule: {
        strategy: "full-only",
        fullMode: "interval",
        fullEvery: { value: 7, unit: "day" },
        startupDelaySeconds: 10,
      },
    });
    const runtime: PlanRuntimeState = {
      backupSetId: deriveSetId(),
      scheduleAnchorAt: base.toISOString(),
      lastSuccessAt: base.toISOString(),
      lastFullSuccessAt: base.toISOString(),
      lastSuccessMode: "full",
      consecutiveFailures: 0,
    };
    expect(postSaveGraceMs(plan)).toBe(7 * DAY_MS);
    expect(durationToMs({ value: 2, unit: "hour" })).toBe(2 * HOUR_MS);
    expect(durationToMs({ value: 30, unit: "minute" })).toBe(30 * MINUTE_MS);
    expect(durationToMs({ value: 7, unit: "day" })).toBe(7 * DAY_MS);
    expect(chooseDueMode(plan, runtime, new Date(base.getTime() + 6 * DAY_MS))).toBeNull();
    expect(chooseDueMode(plan, runtime, new Date(base.getTime() + 7 * DAY_MS))).toBe("full");
    expect(nextScheduledAt(plan, runtime)?.getTime()).toBe(base.getTime() + 7 * DAY_MS);
    runtime.firstBackupAfter = new Date(base.getTime() + 8 * DAY_MS).toISOString();
    expect(chooseDueMode(plan, runtime, new Date(base.getTime() + 7 * DAY_MS))).toBeNull();
    expect(nextIncrementalDueAt(plan, runtime)).toBeUndefined();
  });
});

describe("settings validation", () => {
  it("validates and normalizes retention, schedule, profile, and targets", () => {
    const plan = makePlan();
    const normalized = validateBackupPlan({
      ...plan,
      name: "  Named  ",
      target: { kind: "oss", region: "oss-cn-hangzhou", bucket: "my-bucket-1", prefix: "/notes/backups/" },
    });
    expect(normalized.name).toBe("Named");
    expect(normalized.target).toEqual({
      kind: "oss",
      region: "cn-hangzhou",
      bucket: "my-bucket-1",
      prefix: "notes/backups",
    });
    expect(() => validateBackupPlan({ ...plan, retention: { ...plan.retention, days: 0 } })).toThrow(/保留天数/);
    expect(() =>
      validateBackupPlan({
        ...plan,
        schedule: { ...plan.schedule, incrementalEvery: { value: 25, unit: "hour" } },
      }),
    ).toThrow(/不能超过全量/);
    expect(plan.readableBackups).toBe("markdown");
    expect(plan.schedule.strategy).toBe("full-and-incremental");
    expect(plan.schedule.fullMode).toBe("startup-catchup");
    expect(plan.schedule.fullEvery).toEqual({ value: 1, unit: "day" });
    expect(plan.schedule.incrementalEvery).toEqual({ value: 30, unit: "minute" });
    expect(plan.schedule.startupDelaySeconds).toBe(10);
    expect(() =>
      validateBackupPlan({
        ...plan,
        schedule: { ...plan.schedule, strategy: "full-only", fullEvery: { value: 0, unit: "day" } },
      }),
    ).toThrow(/全量备份间隔/);
    expect(() =>
      validateBackupPlan({
        ...plan,
        schedule: { ...plan.schedule, startupDelaySeconds: 0 },
      }),
    ).toThrow(/延迟秒数/);
    expect(() => validateBackupPlan({ ...plan, readableBackups: "everything-else" as never })).toThrow(/可读备份文件夹/);
    expect(defaultPlanName(new Date(2026, 11, 19, 16, 58))).toBe("知识库备份 20261219");
    const legacyMigrated = validateBackupPlan({ ...plan, readableBackups: undefined, readableMirror: "off" } as never);
    expect(legacyMigrated.readableBackups).toBe("off");
    expect(() => validateBackupPlan({ ...plan, target: { kind: "local", path: "relative/path" } })).toThrow(/绝对路径/);
    expect(() => validateBackupPlan({ ...plan, target: { kind: "oss", region: "cn-hangzhou", bucket: "Bad_Bucket", prefix: "" } })).toThrow(/Bucket/);
    expect(() =>
      validateBackupPlan({
        ...plan,
        target: { kind: "oss", region: "cn-hangzhou", bucket: "good-bucket", prefix: "../escape" },
      }),
    ).toThrow(/前缀/);
    expect(plan.retention).toEqual({ days: 15, minPoints: 3, graceDays: 7 });
  });

  it("drops corrupt plans on load and compares normalized targets", () => {
    const plan = makePlan();
    const loaded = normalizeLoadedSettings({
      version: 1,
      plans: [plan, { ...plan, id: "not-a-plan" }, { nope: true }],
    });
    expect(loaded.plans.map((candidate) => candidate.id)).toEqual([plan.id]);
    expect(sameTarget({ kind: "local", path: "D:\\Backups" }, { kind: "local", path: "D:\\Backups" })).toBe(true);
    expect(sameTarget({ kind: "local", path: "D:\\Backups" }, { kind: "local", path: "D:\\Other" })).toBe(false);
    expect(
      sameTarget(
        { kind: "oss", region: "cn-hangzhou", bucket: "b1", prefix: "a" },
        { kind: "oss", region: "cn-hangzhou", bucket: "b1", prefix: "a" },
      ),
    ).toBe(true);
  });
});

describe("SecretStorage credential wrapper", () => {
  it("stores opaque JSON per plan, reads it back, and clears it without exposing it in the ID", () => {
    const values = new Map<string, string>();
    const backend = {
      getSecret: (id: string) => values.get(id) ?? null,
      setSecret: (id: string, value: string) => {
        if (!/^[a-z0-9-]+$/.test(id)) throw new Error("bad id");
        values.set(id, value);
      },
    };
    const store = new SecretCredentialStore(backend);
    const planId = "plan-0123456789abcdef";
    expect(store.getOssCredential(planId)).toBeNull();
    store.setOssCredential(planId, { accessKeyId: "LTAI-test", accessKeySecret: "top-secret" });
    expect(store.getOssCredential(planId)).toEqual({ accessKeyId: "LTAI-test", accessKeySecret: "top-secret" });
    expect(SecretCredentialStore.secretId(planId)).toMatch(/^[a-z0-9-]+$/);
    expect(SecretCredentialStore.secretId(planId)).not.toContain("top-secret");
    store.clearOssCredential(planId);
    expect(store.getOssCredential(planId)).toBeNull();
    expect(() => store.setOssCredential(planId, { accessKeyId: "", accessKeySecret: "" })).toThrow(/AccessKey/);
  });
});

describe("local device state", () => {
  let root: string;
  beforeEach(async () => {
    root = await makeTempDir("snapvault-state");
  });
  afterEach(async () => {
    await removeTempDir(root);
  });

  it("round-trips state outside the vault with per-vault isolation and generated backup-set IDs", async () => {
    const vault = path.join(root, "my-vault");
    const stateRoot = path.join(root, "app-state");
    await fs.mkdir(vault);
    const store = LocalStateStore.forVault(vault, stateRoot, "Test Device");
    expect(store.filePath.startsWith(vault + path.sep)).toBe(false);
    const state = await store.load();
    expect(state.deviceName).toBe("Test Device");
    expect(state.plans).toEqual({});
    const planId = "plan-0123456789abcdef";
    const runtime = ensureRuntimeState(state, planId);
    expect(runtime.backupSetId).toMatch(/^vs-[a-f0-9]{24}$/);
    expect(ensureRuntimeState(state, planId)).toBe(runtime);
    runtime.lastSuccessAt = new Date("2026-12-19T08:00:00.000Z").toISOString();
    await store.save(state);
    const reloaded = await new LocalStateStore(store.filePath, vault).load();
    expect(reloaded.deviceId).toBe(state.deviceId);
    expect(reloaded.plans[planId]?.lastSuccessAt).toBe("2026-12-19T08:00:00.000Z");
    expect(reloaded.plans[planId]?.backupSetId).toBe(runtime.backupSetId);
    const dir = vaultStateDirectory(stateRoot, vault);
    expect(path.basename(dir)).toBe(sha256Hex(process.platform === "win32" ? path.resolve(vault).toLowerCase() : path.resolve(vault)).slice(0, 20));
  });

  it("quarantines unreadable state instead of destroying it, and creates a fresh device identity", async () => {
    const vault = path.join(root, "vault");
    const stateRoot = path.join(root, "state");
    const store = LocalStateStore.forVault(vault, stateRoot, "Device B");
    await fs.mkdir(path.dirname(store.filePath), { recursive: true });
    await fs.writeFile(store.filePath, "{not json");
    const loaded = await store.load();
    expect(loaded.deviceName).toBe("Device B");
    expect(loaded.plans).toEqual({});
    const files = await fs.readdir(path.dirname(store.filePath));
    expect(files.some((name) => name.startsWith("state.json.unreadable-"))).toBe(true);
    expect(await exists(store.filePath)).toBe(false);
  });

  it("creates unique backup-set IDs per call and keeps runtime history separate from settings", () => {
    const a = createEmptyState("D:\\Vault", "A");
    const b = createEmptyState("D:\\Vault", "B");
    expect(a.deviceId).not.toBe(b.deviceId);
    const runtime = ensureRuntimeState(a, "plan-0123456789abcdef");
    expect(runtime.backupSetId.startsWith("vs-")).toBe(true);
    expect(Object.keys(a)).not.toContain("settings");
  });
});
