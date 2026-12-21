import { SnapVaultError } from "../core/errors";
import { PLAN_ID_RE } from "../core/format";
import type { OssCredential } from "../core/types";

/** The small synchronous part of Obsidian's SecretStorage used by SnapVault. */
export interface SecretBackend {
  getSecret(id: string): string | null;
  setSecret(id: string, secret: string): void;
}

/**
 * OSS credentials are stored per plan in Obsidian SecretStorage (OS-backed on
 * desktop). They are never written to data.json, the vault, manifests, or logs.
 */
export class SecretCredentialStore {
  private readonly backend: SecretBackend;

  constructor(backend: SecretBackend) {
    this.backend = backend;
  }

  static secretId(planId: string): string {
    if (!PLAN_ID_RE.test(planId)) throw new SnapVaultError("INVALID_PLAN", "备份计划标识无效。");
    return `snapvault-${planId}-oss`;
  }

  getOssCredential(planId: string): OssCredential | null {
    const raw = this.backend.getSecret(SecretCredentialStore.secretId(planId));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<OssCredential>;
      if (
        typeof parsed.accessKeyId !== "string" ||
        !parsed.accessKeyId ||
        typeof parsed.accessKeySecret !== "string" ||
        !parsed.accessKeySecret
      ) {
        return null;
      }
      return {
        accessKeyId: parsed.accessKeyId,
        accessKeySecret: parsed.accessKeySecret,
        ...(typeof parsed.securityToken === "string" && parsed.securityToken
          ? { securityToken: parsed.securityToken }
          : {}),
      };
    } catch {
      return null;
    }
  }

  setOssCredential(planId: string, credential: OssCredential): void {
    if (!credential.accessKeyId.trim() || !credential.accessKeySecret) {
      throw new SnapVaultError("CREDENTIALS_MISSING", "请填写 OSS AccessKey ID 和 AccessKey Secret。");
    }
    const id = SecretCredentialStore.secretId(planId);
    const value = JSON.stringify({
      accessKeyId: credential.accessKeyId.trim(),
      accessKeySecret: credential.accessKeySecret,
      ...(credential.securityToken ? { securityToken: credential.securityToken } : {}),
    });
    try {
      this.backend.setSecret(id, value);
    } catch (error) {
      throw new SnapVaultError("TARGET_ACCESS", "无法把 OSS 凭据保存到 Obsidian 的密钥存储。", { cause: error });
    }
    if (this.backend.getSecret(id) !== value) {
      throw new SnapVaultError("TARGET_ACCESS", "OSS 凭据写入后校验失败，请重试。");
    }
  }

  /** SecretStorage has no delete API; clearing the value removes the usable credential. */
  clearOssCredential(planId: string): void {
    try {
      this.backend.setSecret(SecretCredentialStore.secretId(planId), "");
    } catch {
      // The plan is already being removed or switched to local. Never fail data cleanup here.
    }
  }
}
