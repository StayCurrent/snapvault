import { XMLParser } from "fast-xml-parser";
import { md5Base64, randomHex, utf8ToBytes } from "../core/codec";
import { errorCode, SnapVaultError } from "../core/errors";
import {
  sanitizeOssPrefix,
  storageKeySegments,
  validateBucketName,
  validateOssRegion,
} from "../core/path-utils";
import type { OssCredential, OssTargetConfig } from "../core/types";
import { headerValue, type HttpRequest, type HttpResponse, type HttpTransport } from "./http";
import {
  buildOssV1StringToSign,
  encodeOssObjectPath,
  ossAuthorization,
  signOssV1,
} from "./oss-signer";
import type { PutOptions, StorageTarget, StoredObjectInfo } from "./target";
import { canonicalS3Query, encodeS3Path, s3AmzDate, sha256Payload, signS3Request } from "./s3-signer";

interface OssErrorPayload {
  Code?: string;
  Message?: string;
  RequestId?: string;
}

const xmlParser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  trimValues: false,
  processEntities: true,
});

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function parseXml(text: string): Record<string, unknown> {
  try {
    return xmlParser.parse(text) as Record<string, unknown>;
  } catch (error) {
    throw new SnapVaultError("OSS_RESPONSE", "OSS 返回了无法解析的响应。", { cause: error });
  }
}

function normalizeEndpoint(endpoint: string | undefined, bucket: string, region: string, provider: "aliyun" | "s3"): string {
  if (!endpoint || endpoint.trim() === "") return provider === "s3" ? `https://${bucket}.s3.${region}.amazonaws.com` : `https://${bucket}.oss-${region}.aliyuncs.com`;
  let url: URL;
  try {
    url = new URL(endpoint.trim());
  } catch (error) {
    throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS Endpoint 不是有效的网址。", { cause: error });
  }
  if (url.protocol !== "https:") {
    throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS Endpoint 必须使用 HTTPS。");
  }
  if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS Endpoint 只应包含协议和主机名，例如 https://oss-cn-hangzhou.aliyuncs.com。");
  }
  if (!url.hostname) {
    throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS Endpoint 主机名无效。");
  }
  if (url.hostname === bucket || url.hostname.startsWith(`${bucket}.`)) return url.origin;
  return `${url.protocol}//${bucket}.${url.host}`;
}

function friendlyOssError(status: number, code: string, message: string): SnapVaultError {
  const detail = message.trim().slice(0, 240);
  if (code === "InvalidAccessKeyId") {
    return new SnapVaultError("OSS_AUTH", "OSS AccessKey ID 无效或已被禁用。");
  }
  if (code === "SignatureDoesNotMatch") {
    return new SnapVaultError("OSS_SIGNATURE", "OSS 签名校验失败，请检查 AccessKey Secret 是否正确。");
  }
  if (code === "InvalidAccessKeySecret") {
    return new SnapVaultError("OSS_AUTH", "OSS AccessKey Secret 不正确。");
  }
  if (status === 403 || code === "AccessDenied") {
    return new SnapVaultError("OSS_FORBIDDEN", `OSS 拒绝访问：${detail || "当前账号缺少所需权限。"}`);
  }
  if (code === "NoSuchBucket" || code === "InvalidBucketName") {
    return new SnapVaultError("OSS_BUCKET_NOT_FOUND", "找不到指定的 OSS Bucket，请检查名称和地域。");
  }
  if (status === 404) return new SnapVaultError("OSS_NOT_FOUND", "OSS 中找不到请求的对象。");
  if (status === 409 || status === 412 || code === "FileAlreadyExists" || code === "PreconditionFailed") {
    return new SnapVaultError("OSS_PRECONDITION", "目标对象已存在或条件不满足，OSS 未执行覆盖。");
  }
  if (status === 429 || code === "QpsLimitExceeded" || code === "TooManyRequests") {
    return new SnapVaultError("OSS_RATE_LIMIT", "OSS 请求过于频繁，请稍后重试。");
  }
  if (status >= 500) {
    return new SnapVaultError("OSS_SERVER", `OSS 服务暂时不可用（${status}）：${detail || code || "服务端错误"}`);
  }
  return new SnapVaultError(
    "OSS_HTTP",
    `OSS 请求失败（HTTP ${status}${code ? `，${code}` : ""}）：${detail || "请检查 OSS 配置。"}`,
  );
}

export class OssTarget implements StorageTarget {
  readonly kind = "oss" as const;
  readonly description: string;
  readonly config: OssTargetConfig;
  private readonly credential: OssCredential;
  private readonly transport: HttpTransport;
  private readonly clock: () => Date;
  private readonly origin: string;
  private readonly remotePrefix: string;
  private readonly provider: "aliyun" | "s3";

  constructor(
    config: OssTargetConfig,
    credential: OssCredential,
    transport: HttpTransport,
    clock: () => Date = () => new Date(),
  ) {
    const bucket = validateBucketName(config.bucket);
    const region = validateOssRegion(config.region);
    const prefix = sanitizeOssPrefix(config.prefix);
    this.config = { kind: "oss", region, bucket, prefix, ...(config.endpoint ? { endpoint: config.endpoint } : {}) };
    if (config.provider === "s3") this.config.provider = "s3";
    this.provider = this.config.provider ?? "aliyun";
    if (!credential.accessKeyId?.trim() || !credential.accessKeySecret) {
      throw new SnapVaultError("CREDENTIALS_MISSING", "请填写 OSS AccessKey ID 和 AccessKey Secret。");
    }
    this.credential = {
      accessKeyId: credential.accessKeyId.trim(),
      accessKeySecret: credential.accessKeySecret,
      ...(credential.securityToken ? { securityToken: credential.securityToken } : {}),
    };
    this.transport = transport;
    this.clock = clock;
    this.origin = normalizeEndpoint(config.endpoint, bucket, region, this.provider);
    this.remotePrefix = prefix ? `${prefix}/` : "";
    this.description = `阿里云 OSS：${bucket}${prefix ? `/${prefix}` : ""}（${region}）`;
  }

  private remoteKey(key: string, allowEmpty = false): string {
    const segments = storageKeySegments(key, false);
    if (segments.length === 0 && !allowEmpty) {
      throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS 对象键不能为空。");
    }
    return `${this.remotePrefix}${segments.join("/")}`;
  }

  private buildUrl(remoteKey: string, query?: URLSearchParams): string {
    const encoded = this.provider === "s3" ? encodeS3Path(remoteKey) : encodeOssObjectPath(remoteKey);
    const base = encoded ? `${this.origin}/${encoded}` : `${this.origin}/`;
    if (!query) return base;
    const queryString = query.toString();
    return queryString ? `${base}?${queryString}` : base;
  }

  private async signedSend(options: {
    method: string;
    remoteKey: string;
    query?: URLSearchParams;
    headers?: Record<string, string>;
    body?: Uint8Array;
    expectedStatuses: number[];
    parseErrorAs?: "default" | "none";
  }): Promise<HttpResponse> {
    const headers: Record<string, string> = {
      Date: this.clock().toUTCString(),
      ...(options.headers ?? {}),
    };
    if (this.provider === "s3") {
      delete headers.Date;
      const { amzDate, dateStamp } = s3AmzDate(this.clock());
      headers["x-amz-date"] = amzDate;
      headers["x-amz-content-sha256"] = sha256Payload(options.body ?? new Uint8Array());
      if (this.credential.securityToken) headers["x-amz-security-token"] = this.credential.securityToken;
      const host = new URL(this.origin).host;
      headers.Authorization = signS3Request({
        method: options.method,
        host,
        region: this.config.region,
        canonicalUri: `/${this.provider === "s3" ? encodeS3Path(options.remoteKey) : ""}`,
        canonicalQuery: canonicalS3Query(options.query ?? new URLSearchParams()),
        headers: { host, ...headers },
        payloadHash: headers["x-amz-content-sha256"],
        accessKeyId: this.credential.accessKeyId,
        accessKeySecret: this.credential.accessKeySecret,
        amzDate,
        dateStamp,
      });
      const request: HttpRequest = {
        url: this.buildUrl(options.remoteKey, options.query),
        method: options.method,
        headers,
        ...(options.body ? { body: options.body } : {}),
      };
      let response: HttpResponse;
      try {
        response = await this.transport.send(request);
      } catch (error) {
        if (error instanceof SnapVaultError) throw error;
        throw new SnapVaultError("OSS_NETWORK", "无法连接对象存储，请检查网络、Endpoint、Region、Bucket 和配置。", { cause: error });
      }
      if (options.expectedStatuses.includes(response.status)) return response;
      if (options.parseErrorAs === "none" && response.status === 404) return response;
      let code = "";
      let message = "";
      try {
        const document = parseXml(new TextDecoder().decode(response.body));
        const payload = (document.Error ?? document) as OssErrorPayload;
        code = typeof payload.Code === "string" ? payload.Code : "";
        message = typeof payload.Message === "string" ? payload.Message : "";
      } catch { /* generic status error */ }
      throw friendlyOssError(response.status, code, message);
    }
    if (options.body) {
      headers["Content-MD5"] = md5Base64(options.body);
      headers["Content-Type"] = "application/octet-stream";
    }
    if (this.credential.securityToken) headers["x-oss-security-token"] = this.credential.securityToken;

    const stringToSign = buildOssV1StringToSign({
      method: options.method,
      bucket: this.config.bucket,
      objectKey: options.remoteKey,
      headers,
    });
    headers.Authorization = ossAuthorization(
      this.credential.accessKeyId,
      signOssV1(this.credential.accessKeySecret, stringToSign),
    );
    const request: HttpRequest = {
      url: this.buildUrl(options.remoteKey, options.query),
      method: options.method,
      headers,
      ...(options.body ? { body: options.body } : {}),
    };
    let response: HttpResponse;
    try {
      response = await this.transport.send(request);
    } catch (error) {
      if (error instanceof SnapVaultError) throw error;
      throw new SnapVaultError(
        "OSS_NETWORK",
        "无法连接阿里云 OSS，请检查网络、Endpoint、Bucket 和地域配置。",
        { cause: error },
      );
    }
    if (options.expectedStatuses.includes(response.status)) return response;
    if (options.parseErrorAs === "none" && response.status === 404) return response;
    let code = "";
    let message = "";
    try {
      const document = parseXml(new TextDecoder().decode(response.body));
      const payload = (document.Error ?? document) as OssErrorPayload;
      code = typeof payload.Code === "string" ? payload.Code : "";
      message = typeof payload.Message === "string" ? payload.Message : "";
    } catch {
      // Use the HTTP status and a generic message if the error body is not XML.
    }
    throw friendlyOssError(response.status, code, message);
  }

  async testConnection(): Promise<void> {
    await this.listDirs("");
    const probeKey = this.remoteKey(`.snapvault-probe/${randomHex(8)}.txt`);
    const payload = utf8ToBytes(`snapvault-probe:${Date.now()}`);
    const headers = { "x-oss-forbid-overwrite": "true" };
    await this.signedSend({
      method: "PUT",
      remoteKey: probeKey,
      headers,
      body: payload,
      expectedStatuses: [200],
    });
    try {
      const retrieved = await this.signedSend({
        method: "GET",
        remoteKey: probeKey,
        expectedStatuses: [200],
      });
      if (retrieved.body.byteLength !== payload.byteLength || retrieved.body[0] !== payload[0]) {
        throw new SnapVaultError("VERIFICATION_FAILED", "OSS 写入后读回的内容不一致。");
      }
    } finally {
      await this.signedSend({
        method: "DELETE",
        remoteKey: probeKey,
        expectedStatuses: [200, 204],
      });
    }
  }

  private async sendObjectPut(remoteKey: string, data: Uint8Array, options?: PutOptions): Promise<void> {
    await this.signedSend({
      method: "PUT",
      remoteKey,
      headers: options?.forbidOverwrite
        ? this.provider === "s3" ? { "If-None-Match": "*" } : { "x-oss-forbid-overwrite": "true" }
        : undefined,
      body: data,
      expectedStatuses: [200],
    });
  }

  async put(key: string, data: Uint8Array, options?: PutOptions): Promise<void> {
    await this.sendObjectPut(this.remoteKey(key), data, options);
  }

  async get(key: string): Promise<Uint8Array> {
    try {
      const response = await this.signedSend({
        method: "GET",
        remoteKey: this.remoteKey(key),
        expectedStatuses: [200],
      });
      return response.body;
    } catch (error) {
      if (errorCode(error) === "OSS_NOT_FOUND") {
        throw new SnapVaultError("TARGET_NOT_FOUND", "OSS 中找不到所需的数据对象。", { cause: error });
      }
      throw error;
    }
  }

  async head(key: string): Promise<StoredObjectInfo | null> {
    const remoteKey = this.remoteKey(key);
    const response = await this.signedSend({
      method: "HEAD",
      remoteKey,
      expectedStatuses: [200],
      parseErrorAs: "none",
    });
    if (response.status === 404) return null;
    const size = Number(headerValue(response.headers, "content-length") ?? "0");
    const etagRaw = headerValue(response.headers, "etag");
    const lastModifiedRaw = headerValue(response.headers, "last-modified");
    const lastModified = lastModifiedRaw && !Number.isNaN(Date.parse(lastModifiedRaw))
      ? new Date(lastModifiedRaw).toISOString()
      : undefined;
    return {
      key,
      size: Number.isFinite(size) ? size : 0,
      ...(etagRaw ? { etag: etagRaw.replace(/^"|"$/g, "") } : {}),
      ...(lastModified ? { lastModified } : {}),
    };
  }

  async putIfAbsent(key: string, data: Uint8Array): Promise<boolean> {
    const existing = await this.head(key);
    if (existing) return false;
    try {
      await this.put(key, data, { forbidOverwrite: true });
      return true;
    } catch (error) {
      if (errorCode(error) === "OSS_PRECONDITION") return false;
      throw error;
    }
  }

  async list(prefix: string): Promise<StoredObjectInfo[]> {
    // The plugin only lists directory prefixes (ending in "/") or the empty root prefix.
    if (prefix !== "" && !prefix.endsWith("/")) {
      throw new SnapVaultError("BAD_TARGET_CONFIG", "OSS 列举前缀必须为空或以 / 结尾。");
    }
    const normalizedPrefix = `${this.remotePrefix}${storageKeySegments(prefix, true).join("/")}${prefix ? "/" : ""}`;
    const results: StoredObjectInfo[] = [];
    let continuationToken: string | undefined;
    for (let page = 0; page < 10000; page += 1) {
      const query = new URLSearchParams();
      query.set("list-type", "2");
      query.set("max-keys", "1000");
      if (normalizedPrefix) query.set("prefix", normalizedPrefix);
      if (continuationToken) query.set("continuation-token", continuationToken);
      const response = await this.signedSend({
        method: "GET",
        remoteKey: "",
        query,
        expectedStatuses: [200],
      });
      const payload = parseXml(new TextDecoder().decode(response.body));
      const root = payload.ListBucketResult as Record<string, unknown> | undefined;
      if (!root) {
        throw new SnapVaultError("OSS_RESPONSE", "OSS 列举响应缺少 ListBucketResult。");
      }
      for (const raw of asArray(root.Contents)) {
        if (!raw || typeof raw !== "object") continue;
        const item = raw as Record<string, unknown>;
        const remoteKey = typeof item.Key === "string" ? item.Key : "";
        if (!remoteKey || remoteKey.endsWith("/") || !remoteKey.startsWith(this.remotePrefix)) continue;
        const key = remoteKey.slice(this.remotePrefix.length);
        const rawEtag = typeof item.ETag === "string" ? item.ETag : undefined;
        results.push({
          key,
          size: Number(item.Size ?? 0),
          ...(typeof item.LastModified === "string" ? { lastModified: new Date(item.LastModified).toISOString() } : {}),
          ...(rawEtag ? { etag: rawEtag.replace(/^"|"$/g, "") } : {}),
        });
      }
      const truncated = root.IsTruncated === true || root.IsTruncated === "true";
      if (!truncated) return results.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      const next = typeof root.NextContinuationToken === "string" ? root.NextContinuationToken : "";
      if (!next || next === continuationToken) {
        throw new SnapVaultError("OSS_RESPONSE", "OSS 列举结果被截断，但没有返回可用的续页标记。");
      }
      continuationToken = next;
    }
    throw new SnapVaultError("OSS_RESPONSE", "OSS 列举结果页数异常，已停止。");
  }

  async listDirs(prefix: string): Promise<string[]> {
    const relativePrefix = storageKeySegments(prefix, true).join("/");
    const actualPrefix = `${this.remotePrefix}${relativePrefix}${relativePrefix ? "/" : ""}`;
    const results: string[] = [];
    let continuationToken: string | undefined;
    for (let page = 0; page < 10000; page += 1) {
      const query = new URLSearchParams();
      query.set("list-type", "2");
      query.set("delimiter", "/");
      query.set("max-keys", "1000");
      if (actualPrefix) query.set("prefix", actualPrefix);
      if (continuationToken) query.set("continuation-token", continuationToken);
      const response = await this.signedSend({
        method: "GET",
        remoteKey: "",
        query,
        expectedStatuses: [200],
      });
      const payload = parseXml(new TextDecoder().decode(response.body));
      const root = payload.ListBucketResult as Record<string, unknown> | undefined;
      if (!root) throw new SnapVaultError("OSS_RESPONSE", "OSS 列举响应缺少 ListBucketResult。");
      for (const raw of asArray(root.CommonPrefixes)) {
        const item = raw as Record<string, unknown> | undefined;
        const remotePrefixValue = typeof item?.Prefix === "string" ? item.Prefix : "";
        if (!remotePrefixValue.startsWith(actualPrefix)) continue;
        const relative = remotePrefixValue.slice(actualPrefix.length).replace(/\/+$/, "");
        if (relative) results.push(relative);
      }
      const truncated = root.IsTruncated === true || root.IsTruncated === "true";
      if (!truncated) return [...new Set(results)].sort();
      const next = typeof root.NextContinuationToken === "string" ? root.NextContinuationToken : "";
      if (!next || next === continuationToken) {
        throw new SnapVaultError("OSS_RESPONSE", "OSS 列举结果被截断，但没有返回可用的续页标记。");
      }
      continuationToken = next;
    }
    throw new SnapVaultError("OSS_RESPONSE", "OSS 列举结果页数异常，已停止。");
  }

  async delete(key: string): Promise<void> {
    await this.signedSend({
      method: "DELETE",
      remoteKey: this.remoteKey(key),
      expectedStatuses: [200, 204],
    });
  }

  async deletePrefix(prefix: string): Promise<number> {
    if (!prefix || !prefix.endsWith("/")) {
      throw new SnapVaultError("BAD_TARGET_CONFIG", "删除目录前缀必须非空并以 / 结尾。");
    }
    const entries = await this.list(prefix);
    for (const entry of entries) await this.delete(entry.key);
    return entries.length;
  }
}
