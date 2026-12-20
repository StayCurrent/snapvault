import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { deriveSetId, randomHex, sha256Hex } from "../core/codec";
import { errorCode, SnapVaultError } from "../core/errors";
import { PLAN_ID_RE, SET_ID_RE } from "../core/format";
import type { LocalDeviceState, PlanRuntimeState } from "../core/types";

export function defaultStateRoot(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  homedir: string = os.homedir(),
): string {
  if (platform === "win32") {
    return path.join(env.APPDATA || path.join(homedir, "AppData", "Roaming"), "SnapVault");
  }
  if (platform === "darwin") {
    return path.join(homedir, "Library", "Application Support", "SnapVault");
  }
  return path.join(env.XDG_STATE_HOME || path.join(homedir, ".local", "state"), "snapvault");
}

export function vaultStateDirectory(root: string, vaultPath: string): string {
  const resolved = path.resolve(vaultPath);
  const identity = process.platform === "win32" ? resolved.toLowerCase() : resolved;
  return path.join(root, "vaults", sha256Hex(identity).slice(0, 20));
}

export function createEmptyState(vaultPath: string, deviceName = os.hostname()): LocalDeviceState {
  const now = new Date().toISOString();
  return {
    version: 1,
    deviceId: `device-${randomHex(12)}`,
    deviceName: deviceName.trim().slice(0, 120) || "Unknown device",
    vaultPath: path.resolve(vaultPath),
    createdAt: now,
    plans: {},
  };
}

function isPlanRuntimeState(value: unknown): value is PlanRuntimeState {
  if (!value || typeof value !== "object") return false;
  const state = value as Partial<PlanRuntimeState>;
  return (
    typeof state.backupSetId === "string" &&
    SET_ID_RE.test(state.backupSetId) &&
    (state.consecutiveFailures === undefined || typeof state.consecutiveFailures === "number")
  );
}

export function validateLocalState(value: unknown, vaultPath: string): LocalDeviceState {
  if (!value || typeof value !== "object") throw new Error("State is not an object");
  const state = value as Partial<LocalDeviceState>;
  if (
    state.version !== 1 ||
    typeof state.deviceId !== "string" ||
    typeof state.deviceName !== "string" ||
    typeof state.vaultPath !== "string" ||
    typeof state.createdAt !== "string" ||
    !state.plans ||
    typeof state.plans !== "object"
  ) {
    throw new Error("State shape is invalid");
  }
  const plans: Record<string, PlanRuntimeState> = {};
  for (const [planId, runtime] of Object.entries(state.plans)) {
    if (!PLAN_ID_RE.test(planId) || !isPlanRuntimeState(runtime)) continue;
    plans[planId] = {
      ...runtime,
      consecutiveFailures: Number.isFinite(runtime.consecutiveFailures) ? Math.max(0, runtime.consecutiveFailures) : 0,
    };
  }
  return {
    version: 1,
    deviceId: state.deviceId,
    deviceName: state.deviceName,
    vaultPath: path.resolve(vaultPath),
    createdAt: state.createdAt,
    plans,
  };
}

export function newRuntimeState(): PlanRuntimeState {
  return { backupSetId: deriveSetId(), consecutiveFailures: 0 };
}

/** Returns the runtime state for a plan without writing it; callers persist state. */
export function ensureRuntimeState(state: LocalDeviceState, planId: string): PlanRuntimeState {
  const existing = state.plans[planId];
  if (existing) return existing;
  const created = newRuntimeState();
  state.plans[planId] = created;
  return created;
}

/**
 * Local state lives outside the vault so Obsidian Sync or another file sync tool
 * cannot merge run histories or share backup-set IDs between devices.
 */
export class LocalStateStore {
  readonly filePath: string;
  readonly vaultPath: string;
  readonly warning?: string;
  private readonly deviceName: string;

  constructor(filePath: string, vaultPath: string, deviceName?: string) {
    this.filePath = path.resolve(filePath);
    this.vaultPath = path.resolve(vaultPath);
    this.deviceName = deviceName ?? os.hostname();
  }

  static forVault(
    vaultPath: string,
    rootDir: string = defaultStateRoot(),
    deviceName?: string,
  ): LocalStateStore {
    return new LocalStateStore(
      path.join(vaultStateDirectory(rootDir, vaultPath), "state.json"),
      vaultPath,
      deviceName,
    );
  }

  async load(): Promise<LocalDeviceState> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      return validateLocalState(JSON.parse(raw) as unknown, this.vaultPath);
    } catch (error) {
      if (errorCode(error) !== "ENOENT") {
        // Keep the unreadable file for diagnosis instead of silently destroying it.
        const corrupt = `${this.filePath}.unreadable-${Date.now()}`;
        await fs.rename(this.filePath, corrupt).catch(() => undefined);
      }
      return createEmptyState(this.vaultPath, this.deviceName);
    }
  }

  async save(state: LocalDeviceState): Promise<void> {
    const directory = path.dirname(this.filePath);
    try {
      await fs.mkdir(directory, { recursive: true });
      const temporary = `${this.filePath}.${randomHex(4)}.tmp`;
      const raw = JSON.stringify(state, null, 2);
      await fs.writeFile(temporary, raw, { encoding: "utf8", mode: 0o600 });
      try {
        await fs.rename(temporary, this.filePath);
      } catch (error) {
        if (process.platform === "win32" && ["EEXIST", "EPERM"].includes(errorCode(error) ?? "")) {
          await fs.rm(this.filePath, { force: true });
          await fs.rename(temporary, this.filePath);
        } else {
          throw error;
        }
      }
    } catch (error) {
      throw new SnapVaultError("TARGET_ACCESS", "无法保存 SnapVault 的本地运行状态。", { cause: error });
    }
  }
}
