import { describe, expect, it } from "vitest";
import { buildPlanExport, parsePlanExport, PLAN_EXPORT_FORMAT, PLAN_EXPORT_VERSION, serializePlanExport } from "../src/core/plan-transfer";
import { createBackupPlan } from "../src/core/settings";
import type { BackupPlan } from "../src/core/types";

function localPlan(name = "Notes backup"): BackupPlan {
  return createBackupPlan({
    name,
    target: { kind: "local", path: "D:\\Backups\\MyVault" },
    profile: "notes",
    readableBackups: "delta-markdown",
    schedule: {
      strategy: "full-and-incremental",
      fullMode: "interval",
      fullEvery: { value: 2, unit: "hour" },
      startupDelaySeconds: 10,
      incrementalEvery: { value: 30, unit: "minute" },
    },
    retention: { days: 14, minPoints: 2, graceDays: 7 },
    now: new Date("2026-12-21T01:02:03.000Z"),
  });
}

function ossPlan(name = "Cloud archive"): BackupPlan {
  return createBackupPlan({
    name,
    target: { kind: "oss", region: "cn-hangzhou", bucket: "my-private-bucket", prefix: "vault/notes", endpoint: "https://oss-cn-hangzhou.aliyuncs.com" },
    profile: "notes-and-settings",
    readableBackups: "all",
    schedule: {
      strategy: "full-only",
      fullMode: "startup-catchup",
      fullEvery: { value: 1, unit: "day" },
      startupDelaySeconds: 15,
    },
    retention: { days: 30, minPoints: 3, graceDays: 12 },
    now: new Date("2026-12-21T01:02:03.000Z"),
  });
}

describe("backup plan import and export", () => {
  it("exports portable configuration without ids, runtime history, or any OSS credential", () => {
    const local = localPlan();
    const oss = ossPlan();
    const document = buildPlanExport([local, oss], new Date("2026-12-21T05:00:00.000Z"), {
      getCredential: () => {
        throw new Error("The default export must never read credentials");
      },
    });
    expect(document.format).toBe(PLAN_EXPORT_FORMAT);
    expect(document.version).toBe(PLAN_EXPORT_VERSION);
    expect(document.exportedAt).toBe("2026-12-21T05:00:00.000Z");
    expect(document.includesSecrets).toBe(false);
    expect(document.version).toBe(2);
    expect(document.plans).toHaveLength(2);
    expect(Object.keys(document.plans[0]!).sort()).toEqual(["name", "profile", "readableBackups", "retention", "schedule", "target"]);
    expect(document.plans[1]!.target).toEqual({
      kind: "oss",
      region: "cn-hangzhou",
      bucket: "my-private-bucket",
      prefix: "vault/notes",
      endpoint: "https://oss-cn-hangzhou.aliyuncs.com",
    });
    expect(document.plans[1]!.readableBackups).toBe("all");
    expect(document.plans[1]!.retention.graceDays).toBe(12);
    const text = serializePlanExport([local, oss], new Date("2026-12-21T05:00:00.000Z"));
    expect(text.endsWith("\n")).toBe(true);
    expect(text).not.toMatch(/"(?:id|accessKeyId|accessKeySecret|securityToken|backupSetId|lastSuccessAt|password)"\s*:/i);
  });

  it("imports all plans paused with fresh ids and ignores extra credential-like properties", () => {
    const local = localPlan();
    const oss = ossPlan();
    const document = buildPlanExport([local, oss]) as unknown as { plans: Array<Record<string, unknown>> };
    document.plans[0]!.id = "plan-original";
    document.plans[0]!.enabled = true;
    document.plans[0]!.accessKeyId = "must-not-be-imported";
    document.plans[0]!.accessKeySecret = "must-not-be-imported";
    document.plans[1]!.securityToken = "must-not-be-imported";
    const parsed = parsePlanExport(JSON.stringify(document), [], new Date("2026-12-21T06:00:00.000Z"));
    expect(parsed.plans).toHaveLength(2);
    expect(parsed.plans.every((plan) => plan.enabled === false)).toBe(true);
    expect(parsed.plans[0]!.id).not.toBe("plan-original");
    expect(parsed.plans[0]!.id).not.toBe(local.id);
    expect(parsed.plans[1]!.id).not.toBe(oss.id);
    expect(new Set(parsed.plans.map((plan) => plan.id)).size).toBe(2);
    expect(parsed.plans[0]!.createdAt).toBe("2026-12-21T06:00:00.000Z");
    expect(parsed.plans[0]!.readableBackups).toBe("delta-markdown");
    expect(parsed.plans[1]!.schedule.fullEvery).toEqual({ value: 1, unit: "day" });
    expect(JSON.stringify(parsed.plans)).not.toMatch(/accessKey|securityToken|must-not-be-imported|password/i);
    expect(JSON.stringify(serializePlanExport(parsed.plans))).not.toMatch(/accessKey|securityToken|must-not-be-imported/i);
  });

  it("keeps generated ids distinct from existing plans and from one another", () => {
    const exported = serializePlanExport([localPlan(), localPlan("Second")]);
    const first = parsePlanExport(exported, []);
    const second = parsePlanExport(exported, first.plans.map((plan) => plan.id));
    const all = [...first.plans, ...second.plans].map((plan) => plan.id);
    expect(all).toHaveLength(4);
    expect(new Set(all).size).toBe(4);
  });

  it("rejects malformed, unsupported, empty, credential-ambiguous, and partially invalid files as a whole", () => {
    const document = buildPlanExport([localPlan()]);
    expect(() => parsePlanExport("{not json", [])).toThrow(/JSON/);
    expect(() => parsePlanExport({ ...document, format: "other-app" }, [])).toThrow(/导出文件/);
    expect(() => parsePlanExport({ ...document, version: 99 }, [])).toThrow(/版本/);
    expect(() => parsePlanExport({ ...document, includesSecrets: undefined }, [])).toThrow(/缺少/);
    expect(() => parsePlanExport({ ...document, plans: [] }, [])).toThrow(/没有包含/);
    expect(() => parsePlanExport([], [])).toThrow(/导出文件/);
    const withBadSecond = {
      ...document,
      plans: [
        document.plans[0]!,
        { ...document.plans[0]!, target: { kind: "local", path: "relative/path" } },
      ],
    };
    expect(() => parsePlanExport(withBadSecond, [])).toThrow(/所有计划均未导入/);
  });

  it("includes OSS credentials only when explicitly requested, and never includes them for local plans", () => {
    const local = localPlan();
    const oss = ossPlan();
    const credential = { accessKeyId: "LTAI-example", accessKeySecret: "plain-secret-value", securityToken: "sts-token-value" };
    const providerCalls: string[] = [];
    const document = buildPlanExport([local, oss], new Date("2026-12-21T07:00:00.000Z"), {
      includeSecrets: true,
      getCredential: (id) => {
        providerCalls.push(id);
        return id === oss.id ? credential : null;
      },
    });
    expect(document.version).toBe(2);
    expect(document.includesSecrets).toBe(true);
    expect(providerCalls).toEqual([oss.id]);
    expect(document.plans[0]).not.toHaveProperty("credentials");
    expect(document.plans[1]!.credentials).toEqual(credential);
    const text = serializePlanExport([oss], new Date("2026-12-21T07:00:00.000Z"), {
      includeSecrets: true,
      getCredential: () => credential,
    });
    expect(JSON.parse(text)).toMatchObject({ includesSecrets: true, plans: [{ credentials: credential }] });

    const parsed = parsePlanExport(document, [], new Date("2026-12-21T08:00:00.000Z"));
    expect(parsed.includesSecrets).toBe(true);
    expect(parsed.plans.every((plan) => !plan.enabled)).toBe(true);
    const importedOss = parsed.plans.find((plan) => plan.target.kind === "oss")!;
    expect(parsed.credentials[importedOss.id]).toEqual(credential);
    expect(Object.keys(parsed.credentials)).toEqual([importedOss.id]);
    expect(JSON.stringify(parsed.plans)).not.toContain("plain-secret-value");
  });

  it("accepts legacy version-1 exports and rejects malformed or misplaced included credentials", () => {
    const current = buildPlanExport([localPlan(), ossPlan()]);
    const legacy = { ...current, version: 1, includesSecrets: false };
    const parsedLegacy = parsePlanExport(legacy, []);
    expect(parsedLegacy.includesSecrets).toBe(false);
    expect(parsedLegacy.credentials).toEqual({});
    expect(parsedLegacy.plans).toHaveLength(2);
    expect(() => parsePlanExport({ ...legacy, includesSecrets: true }, [])).toThrow(/旧版导出文件/);

    const credential = { accessKeyId: "LTAI-example", accessKeySecret: "plain-secret-value" };
    const invalidSecretShape = {
      ...current,
      includesSecrets: true,
      plans: [{ ...current.plans[1]!, credentials: { ...credential, accessKeySecret: "" } }],
    };
    expect(() => parsePlanExport(invalidSecretShape, [])).toThrow(/不完整的 OSS 凭据/);
    const secretOnLocal = {
      ...current,
      includesSecrets: true,
      plans: [{ ...current.plans[0]!, credentials: credential }],
    };
    expect(() => parsePlanExport(secretOnLocal, [])).toThrow(/本地计划不应包含/);
    const declaredExcluded = { ...current, includesSecrets: false, plans: [{ ...current.plans[1]!, credentials: credential }] };
    const ignored = parsePlanExport(declaredExcluded, []);
    expect(ignored.credentials).toEqual({});
    expect(JSON.stringify(ignored.plans)).not.toContain("plain-secret-value");
  });
});
