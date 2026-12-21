import { derivePlanId } from "./codec";
import { SnapVaultError } from "./errors";
import { validateBackupPlan } from "./settings";
import type { BackupPlan, OssCredential } from "./types";

export const PLAN_EXPORT_FORMAT = "snapvault-plan-export";
/** Version 2 adds opt-in OSS credentials; version 1 files remain importable. */
export const PLAN_EXPORT_VERSION = 2;
export const PLAN_EXPORT_MAX_PLANS = 200;

/**
 * Portable plan configuration. `credentials` is omitted by default and is only
 * present for an OSS plan when the user explicitly chose to include secrets.
 */
export interface PlanTransferEntry {
  name: string;
  target: BackupPlan["target"];
  profile: BackupPlan["profile"];
  readableBackups: BackupPlan["readableBackups"];
  schedule: BackupPlan["schedule"];
  retention: BackupPlan["retention"];
  credentials?: OssCredential;
}

export interface PlanExportDocument {
  format: typeof PLAN_EXPORT_FORMAT;
  version: typeof PLAN_EXPORT_VERSION;
  exportedAt: string;
  includesSecrets: boolean;
  plans: PlanTransferEntry[];
}

export interface ParsedPlanImport {
  exportedAt?: string;
  /** Whether the file declares that the user opted in to include credentials. */
  includesSecrets: boolean;
  plans: BackupPlan[];
  /** Keyed by each newly generated plan id; absent entries have no credentials in the file. */
  credentials: Record<string, OssCredential>;
}

export interface PlanExportOptions {
  /** Default false. Only an explicit true reads stored OSS credentials into the export. */
  includeSecrets?: boolean;
  /** Required to export credentials when includeSecrets is true. */
  getCredential?: (planId: string) => OssCredential | null | undefined;
}

function cleanCredential(raw: unknown, incompleteMessage: string, invalidMessage: string): OssCredential {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new SnapVaultError("INVALID_PLAN", invalidMessage);
  }
  const value = raw as Partial<OssCredential>;
  const accessKeyId = typeof value.accessKeyId === "string" ? value.accessKeyId.trim() : "";
  const accessKeySecret = typeof value.accessKeySecret === "string" ? value.accessKeySecret : "";
  if (!accessKeyId || !accessKeySecret) {
    throw new SnapVaultError("INVALID_PLAN", incompleteMessage);
  }
  const securityToken = typeof value.securityToken === "string" && value.securityToken ? value.securityToken : undefined;
  return {
    accessKeyId,
    accessKeySecret,
    ...(securityToken ? { securityToken } : {}),
  };
}

/**
 * Build a portable export. With the default options this contains no secrets
 * and never touches the credential store. Only options.includeSecrets=true
 * reads OSS credentials (AccessKey ID/Secret and optional security token).
 */
export function buildPlanExport(
  plans: BackupPlan[],
  now: Date = new Date(),
  options: PlanExportOptions = {},
): PlanExportDocument {
  if (plans.length === 0) {
    throw new SnapVaultError("INVALID_PLAN", "没有选择要导出的备份计划。");
  }
  if (plans.length > PLAN_EXPORT_MAX_PLANS) {
    throw new SnapVaultError("INVALID_PLAN", "一次最多导出 200 个备份计划。");
  }
  const includeSecrets = options.includeSecrets === true;
  return {
    format: PLAN_EXPORT_FORMAT,
    version: PLAN_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    includesSecrets: includeSecrets,
    plans: plans.map((source) => {
      const plan = validateBackupPlan(source);
      const entry: PlanTransferEntry = {
        name: plan.name,
        target: plan.target,
        profile: plan.profile,
        readableBackups: plan.readableBackups,
        schedule: plan.schedule,
        retention: plan.retention,
      };
      if (includeSecrets && plan.target.kind === "oss") {
        const stored = options.getCredential?.(plan.id);
        if (stored) {
          entry.credentials = cleanCredential(
            stored,
            "所选 OSS 计划的已保存凭据不完整，未生成导出文件。",
            "所选 OSS 计划的已保存凭据无效，未生成导出文件。",
          );
        }
      }
      return entry;
    }),
  };
}

export function serializePlanExport(
  plans: BackupPlan[],
  now: Date = new Date(),
  options: PlanExportOptions = {},
): string {
  return `${JSON.stringify(buildPlanExport(plans, now, options), null, 2)}\n`;
}

/** Validate the whole document before importing anything. Imported plans are paused and get fresh ids. */
export function parsePlanExport(
  raw: unknown,
  existingIds: Iterable<string>,
  now: Date = new Date(),
): ParsedPlanImport {
  let value = raw;
  if (typeof value === "string") {
    if (value.length > 2_000_000) {
      throw new SnapVaultError("INVALID_PLAN", "导入文件过大，不像是 SnapVault 备份计划导出文件。");
    }
    try {
      value = JSON.parse(value) as unknown;
    } catch (error) {
      throw new SnapVaultError("INVALID_PLAN", "文件不是有效的 JSON。", { cause: error });
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new SnapVaultError("INVALID_PLAN", "这不是 SnapVault 的备份计划导出文件。");
  }
  const object = value as Record<string, unknown>;
  if (object.format !== PLAN_EXPORT_FORMAT) {
    throw new SnapVaultError("INVALID_PLAN", "这不是 SnapVault 的备份计划导出文件。");
  }
  if (object.version !== 1 && object.version !== PLAN_EXPORT_VERSION) {
    throw new SnapVaultError("INVALID_PLAN", "不支持的备份计划导出文件版本。");
  }
  let includesSecrets: boolean;
  if (object.version === 1) {
    if (object.includesSecrets !== false) {
      throw new SnapVaultError("INVALID_PLAN", "旧版导出文件必须明确标记不包含凭据。");
    }
    includesSecrets = false;
  } else {
    if (typeof object.includesSecrets !== "boolean") {
      throw new SnapVaultError("INVALID_PLAN", "导出文件缺少是否包含凭据的标记。");
    }
    includesSecrets = object.includesSecrets;
  }
  if (!Array.isArray(object.plans) || object.plans.length === 0) {
    throw new SnapVaultError("INVALID_PLAN", "导出文件没有包含任何备份计划。");
  }
  if (object.plans.length > PLAN_EXPORT_MAX_PLANS) {
    throw new SnapVaultError("INVALID_PLAN", "导出文件包含过多备份计划（最多 200 个）。");
  }
  const usedIds = new Set(existingIds);
  const imported: BackupPlan[] = [];
  const credentials: Record<string, OssCredential> = {};
  const timestamp = now.toISOString();
  for (const candidate of object.plans) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      throw new SnapVaultError("INVALID_PLAN", "导入文件包含无效的备份计划。");
    }
    const entry = candidate as Partial<PlanTransferEntry>;
    let id = derivePlanId();
    while (usedIds.has(id)) id = derivePlanId();
    usedIds.add(id);
    let plan: BackupPlan;
    try {
      plan = validateBackupPlan({
        id,
        name: entry.name as string,
        // Imports always start paused. Credentials are stored only after the
        // user explicitly selects this plan and confirms the import.
        enabled: false,
        target: entry.target as BackupPlan["target"],
        profile: entry.profile as BackupPlan["profile"],
        readableBackups: entry.readableBackups as BackupPlan["readableBackups"],
        schedule: entry.schedule as BackupPlan["schedule"],
        retention: entry.retention as BackupPlan["retention"],
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    } catch (error) {
      // Keep the original validation detail out of the UI contract: the entire
      // file is rejected, and no partially imported plans are returned.
      throw new SnapVaultError("INVALID_PLAN", "导入文件包含无效的备份计划，所有计划均未导入。", { cause: error });
    }
    if (includesSecrets && entry.credentials !== undefined) {
      if (plan.target.kind !== "oss") {
        throw new SnapVaultError("INVALID_PLAN", "导出文件中的本地计划不应包含 OSS 凭据。");
      }
      const credential = cleanCredential(
        entry.credentials,
        "导出文件包含不完整的 OSS 凭据，所有计划均未导入。",
        "导出文件包含无效的 OSS 凭据，所有计划均未导入。",
      );
      credentials[plan.id] = credential;
    }
    imported.push(plan);
  }
  return {
    exportedAt: typeof object.exportedAt === "string" ? object.exportedAt : undefined,
    includesSecrets,
    plans: imported,
    credentials,
  };
}
