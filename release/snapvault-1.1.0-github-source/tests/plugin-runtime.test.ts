import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parsePlanExport, serializePlanExport } from "../src/core/plan-transfer";
import { createBackupPlan } from "../src/core/settings";
import type { BackupPlan } from "../src/core/types";
import SnapVaultPlugin from "../src/main";
import { FileSystemAdapter, Notice } from "./mocks/obsidian";
import { exists, makeTempDir, readText, removeTempDir, writeFiles } from "./helpers";

describe("plugin runtime orchestration", () => {
  let root: string;
  let vault: string;
  let targetPath: string;
  let plugin: SnapVaultPlugin;
  let savedSettings: unknown;
  let originalAppData: string | undefined;
  let originalXdgState: string | undefined;
  let hostSecretValues: Map<string, string>;

  beforeEach(async () => {
    root = await makeTempDir("snapvault-plugin");
    vault = path.join(root, "vault");
    targetPath = path.join(root, "backups");
    await writeFiles(vault, { "Welcome.md": "hello vault", "folder/Note.md": "first version" });
    originalAppData = process.env.APPDATA;
    originalXdgState = process.env.XDG_STATE_HOME;
    process.env.APPDATA = path.join(root, "appdata");
    process.env.XDG_STATE_HOME = path.join(root, "xdg-state");
    hostSecretValues = new Map();
    const adapter = new FileSystemAdapter();
    adapter.setBasePath(vault);
    const app = {
      vault: { adapter, getName: () => "Test Vault" },
      workspace: { onLayoutReady: (_callback: () => void) => undefined },
      secretStorage: {
        getSecret: (id: string) => hostSecretValues.get(id) ?? null,
        setSecret: (id: string, value: string) => {
          hostSecretValues.set(id, value);
        },
        listSecrets: () => [...hostSecretValues.keys()],
      },
    };
    savedSettings = null;
    plugin = new SnapVaultPlugin(app as never, { id: "snapvault-backup", name: "SnapVault" } as never);
    plugin.loadData = async () => savedSettings;
    plugin.saveData = async (data: unknown) => {
      savedSettings = structuredClone(data);
    };
    await plugin.onload();
    // Keep the wall-clock scheduler from racing the explicit actions under test.
    (plugin as unknown as { pokeScheduler: () => void }).pokeScheduler = () => undefined;
    Notice.messages = [];
  });

  afterEach(async () => {
    plugin.onunload();
    if (originalAppData === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = originalAppData;
    if (originalXdgState === undefined) delete process.env.XDG_STATE_HOME;
    else process.env.XDG_STATE_HOME = originalXdgState;
    await removeTempDir(root);
  });

  function localPlan(): BackupPlan {
    return createBackupPlan({
      name: "Runtime Test Plan",
      target: { kind: "local", path: targetPath },
      profile: "notes",
      schedule: {
        strategy: "full-and-incremental",
        fullMode: "startup-catchup",
        fullEvery: { value: 1, unit: "day" },
        startupDelaySeconds: 10,
        incrementalEvery: { value: 30, unit: "minute" },
      },
      retention: { days: 15, minPoints: 3, graceDays: 7 },
    });
  }

  it("runs a manual first full, incremental, deep verification, restore, and state persistence end-to-end", async () => {
    const saved = await plugin.savePlan(localPlan());
    expect(plugin.settings.plans.map((plan) => plan.id)).toEqual([saved.id]);
    expect(plugin.localState.plans[saved.id]?.backupSetId).toMatch(/^vs-/);
    expect(Date.parse(plugin.localState.plans[saved.id]!.firstBackupAfter!)).toBeGreaterThan(Date.now());
    expect(plugin.localState.plans[saved.id]!.saveGraceVersion).toBe(2);
    expect(await exists(plugin.stateStore.filePath)).toBe(true);
    expect(plugin.stateStore.filePath.startsWith(vault + path.sep)).toBe(false);
    expect(JSON.stringify(savedSettings)).not.toContain("accessKeySecret");

    const first = await plugin.runBackupNow(saved.id, "incremental");
    expect(first?.manifest.mode).toBe("full");
    expect(first?.manifest.files.map((file) => file.path)).toEqual(["Welcome.md", "folder/Note.md"]);
    expect(first?.manifest.stats.added).toBe(2);
    let runtime = plugin.localState.plans[saved.id]!;
    expect(runtime.lastSuccessMode).toBe("full");
    expect(runtime.lastFullSuccessAt).toBe(first?.manifest.createdAt);
    expect(runtime.firstBackupAfter).toBeUndefined();
    expect(runtime.saveGraceVersion).toBe(2);
    expect(runtime.lastError).toBeUndefined();
    expect(runtime.lastReadableError).toBeUndefined();
    expect(runtime.lastReadableFiles).toBe(2);
    const firstFolder = runtime.lastReadableFolder!;
    expect(firstFolder).toMatch(/^\d{17}_全量$/);
    expect(Notice.messages.some((notice) => notice.message.includes("全量备份完成"))).toBe(true);
    expect(await readText(path.join(targetPath, firstFolder), "Welcome.md")).toBe("hello vault");
    expect(await readText(path.join(targetPath, firstFolder), "folder/Note.md")).toBe("first version");

    await writeFiles(vault, { "folder/Note.md": "second version", "New.md": "brand new" });
    const second = await plugin.runBackupNow(saved.id, "incremental");
    expect(second?.manifest.mode).toBe("incremental");
    expect(second?.manifest.previousSnapshotId).toBe(first?.manifest.id);
    expect(second?.runStats.uploadedObjects).toBe(2);
    expect(second?.manifest.files.map((file) => file.path)).toEqual(["New.md", "Welcome.md", "folder/Note.md"]);
    expect(second?.readableBackups).toMatchObject({ files: 3, uploadedFiles: 3 });
    const secondFolder = plugin.localState.plans[saved.id]!.lastReadableFolder!;
    expect(secondFolder).not.toBe(firstFolder);
    expect(secondFolder).toMatch(/_增量$/);
    expect(await readText(path.join(targetPath, secondFolder), "folder/Note.md")).toBe("second version");
    expect(await readText(path.join(targetPath, secondFolder), "New.md")).toBe("brand new");
    // Earlier timestamp folder is still an intact full Markdown copy.
    expect(await readText(path.join(targetPath, firstFolder), "folder/Note.md")).toBe("first version");

    const verify = await plugin.verifyLatest(saved.id);
    expect(verify?.ok).toBe(true);
    expect(verify?.checkedObjects).toBe(3);
    runtime = plugin.localState.plans[saved.id]!;
    expect(runtime.lastVerifyOk).toBe(true);
    expect(runtime.lastVerifiedSnapshotId).toBe(second?.manifest.id);
    expect(runtime.lastVerifySummary).toContain("全部通过");

    const destination = path.join(root, "restored-copy");
    const restored = await plugin.restoreFromPlan({
      plan: saved,
      backupSetId: runtime.backupSetId,
      snapshotId: second!.manifest.id,
      destinationDir: destination,
      selectedPaths: ["folder"],
    });
    expect(restored.restoredFiles).toBe(1);
    expect(await readText(destination, "folder/Note.md")).toBe("second version");
    expect(await exists(path.join(destination, "Welcome.md"))).toBe(false);

    await expect(
      plugin.restoreFromPlan({
        plan: saved,
        backupSetId: runtime.backupSetId,
        snapshotId: second!.manifest.id,
        destinationDir: path.join(vault, "forbidden-restore"),
      }),
    ).rejects.toThrow(/当前知识库之外/);
    expect(await exists(path.join(vault, "forbidden-restore"))).toBe(false);

    const reloaded = await plugin.stateStore.load();
    expect(reloaded.plans[saved.id]?.lastSnapshotId).toBe(second?.manifest.id);
    expect(await exists(path.join(targetPath, ".snapvault", runtime.backupSetId, "snapvault-set.json"))).toBe(true);
  });

  it("pauses without losing history, resets runtime lineage when the target changes, and deleting a plan keeps remote backups", async () => {
    const saved = await plugin.savePlan(localPlan());
    await plugin.setPlanEnabled(saved.id, false);
    expect(plugin.settings.plans[0]?.enabled).toBe(false);
    await plugin.setPlanEnabled(saved.id, true);
    const backup = await plugin.runBackupNow(saved.id, "full");
    const oldRuntime = { ...plugin.localState.plans[saved.id]! };
    const oldSnapshotId = backup!.manifest.id;
    const oldTargetPath = path.join(root, "new-backups");

    const edited = await plugin.savePlan({ ...saved, target: { kind: "local", path: oldTargetPath } });
    expect(edited.id).toBe(saved.id);
    const newRuntime = plugin.localState.plans[saved.id]!;
    expect(newRuntime.backupSetId).not.toBe(oldRuntime.backupSetId);
    expect(newRuntime.lastSuccessAt).toBeUndefined();
    expect(await exists(path.join(targetPath, ".snapvault", oldRuntime.backupSetId, "snapshots", `${oldSnapshotId}.json`))).toBe(true);

    await plugin.deletePlan(saved.id);
    expect(plugin.settings.plans).toEqual([]);
    expect(plugin.localState.plans[saved.id]).toBeUndefined();
    expect(await exists(path.join(targetPath, ".snapvault", oldRuntime.backupSetId, "snapshots", `${oldSnapshotId}.json`))).toBe(true);
    expect(await exists(path.join(targetPath, oldRuntime.lastReadableFolder!, "Welcome.md"))).toBe(true);
    // Deleting a plan never removes target backups.
    const stored = (await plugin.loadData()) as { plans: unknown[] };
    expect(stored.plans).toEqual([]);
  });

  it("runs a full backup after the configured startup delay even while the saved plan has post-save grace", async () => {
    const input = localPlan();
    input.schedule.strategy = "full-only";
    input.schedule.fullMode = "startup-catchup";
    input.schedule.fullEvery = { value: 7, unit: "day" };
    input.schedule.startupDelaySeconds = 5;
    delete input.schedule.incrementalEvery;
    const saved = await plugin.savePlan(input);
    const runtime = plugin.localState.plans[saved.id]!;
    expect(runtime.saveGraceVersion).toBe(2);
    expect(runtime.scheduleModelVersion).toBe(2);
    const graceDelta = Date.parse(runtime.firstBackupAfter!) - Date.now();
    expect(graceDelta).toBeGreaterThan(0);
    expect(graceDelta).toBeLessThanOrEqual(5000);

    const harness = plugin as unknown as {
      startupFullDue: Map<string, number>;
      scheduleStartupFullBackups(): void;
      runScheduledPass(): Promise<void>;
    };
    const before = Date.now();
    harness.scheduleStartupFullBackups();
    const dueAt = harness.startupFullDue.get(saved.id);
    expect(dueAt).toBeDefined();
    expect(dueAt! - before).toBeGreaterThanOrEqual(4500);
    expect(dueAt! - before).toBeLessThanOrEqual(5500);

    // Simulate the configured delay elapsing during this app session.
    harness.startupFullDue.set(saved.id, Date.now() - 1);
    await harness.runScheduledPass();
    const after = plugin.localState.plans[saved.id]!;
    expect(after.lastSuccessMode).toBe("full");
    expect(after.lastSnapshotId).toBeDefined();
    expect(after.lastReadableFolder).toMatch(/_全量$/);
    expect(after.firstBackupAfter).toBeUndefined();
    expect(harness.startupFullDue.has(saved.id)).toBe(false);
    // A restart within the 7-day full interval sees a recent full and schedules nothing.
    harness.scheduleStartupFullBackups();
    expect(harness.startupFullDue.has(saved.id)).toBe(false);
  });

  it("imports only the selected plans, starts them paused, and stores credentials only for selected OSS plans when exported", async () => {
    const makeOss = (name: string, bucket: string): BackupPlan =>
      createBackupPlan({
        name,
        target: { kind: "oss", region: "cn-hangzhou", bucket, prefix: "notes" },
        profile: "notes",
        retention: { days: 30, minPoints: 3, graceDays: 7 },
        now: new Date("2026-12-21T01:00:00.000Z"),
      });
    const first = makeOss("Selected OSS plan", "selected-private-bucket");
    const second = makeOss("Unselected OSS plan", "unselected-private-bucket");
    const local = localPlan();
    const firstCredential = { accessKeyId: "LTAI-selected", accessKeySecret: "selected-secret" };
    const secondCredential = { accessKeyId: "LTAI-unselected", accessKeySecret: "unselected-secret", securityToken: "selected-out-token" };
    const exported = serializePlanExport([first, second, local], new Date("2026-12-21T02:00:00.000Z"), {
      includeSecrets: true,
      getCredential: (id) => id === first.id ? firstCredential : id === second.id ? secondCredential : null,
    });
    const parsed = parsePlanExport(exported, [], new Date("2026-12-21T03:00:00.000Z"));
    const selected = parsed.plans.filter((plan) => plan.name !== "Unselected OSS plan");
    expect(selected).toHaveLength(2);
    const imported = await plugin.importPlanConfigurations(selected, parsed.credentials);
    expect(imported.map((plan) => plan.name).sort()).toEqual(["Runtime Test Plan", "Selected OSS plan"]);
    expect(imported.every((plan) => plan.enabled === false)).toBe(true);
    expect(imported.map((plan) => plan.id)).not.toContain(first.id);
    expect(plugin.settings.plans).toHaveLength(2);
    const importedOss = imported.find((plan) => plan.target.kind === "oss")!;
    expect(plugin.hasOssCredential(importedOss.id)).toBe(true);
    expect(plugin.getOssCredential(importedOss.id)).toEqual(firstCredential);
    expect([...hostSecretValues.keys()]).toEqual([`snapvault-${importedOss.id}-oss`]);
    expect(JSON.stringify(savedSettings)).not.toContain("selected-secret");
    // An OSS plan with included credentials can be enabled after review; all remain paused until explicitly enabled.
    await plugin.setPlanEnabled(importedOss.id, true);
    expect(plugin.settings.plans.find((plan) => plan.id === importedOss.id)?.enabled).toBe(true);
  });
});
