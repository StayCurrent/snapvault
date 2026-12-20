import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { md5Base64 } from "../src/core/codec";
import { errorCode } from "../src/core/errors";
import type { HttpRequest, HttpResponse, HttpTransport } from "../src/targets/http";
import { buildOssV1StringToSign, signOssV1 } from "../src/targets/oss-signer";
import { OssTarget } from "../src/targets/oss-target";
import type { OssTargetConfig } from "../src/core/types";

interface Stored {
  data: Uint8Array;
  lastModified: Date;
}

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function xmlError(status: number, code: string, message = "test error"): HttpResponse {
  const body = new TextEncoder().encode(`<?xml version="1.0"?><Error><Code>${code}</Code><Message>${message}</Message></Error>`);
  return { status, headers: { "content-type": "application/xml" }, body };
}

/** A small in-memory OSS subset with signed-header assertions and paginated ListObjectsV2. */
class FakeOss implements HttpTransport {
  readonly objects = new Map<string, Stored>();
  readonly requests: HttpRequest[] = [];
  readonly bucket = "example-bucket";
  readonly secret = "test-secret-not-in-url";
  pageSize = 1000;
  forcedError: { status: number; code: string; message?: string } | undefined;

  constructor(private readonly now: () => Date) {}

  private response(
    status: number,
    body: Uint8Array = new Uint8Array(),
    headers: Record<string, string> = {},
  ): HttpResponse {
    return { status, headers, body };
  }

  private objectResponse(key: string, stored: Stored, headOnly: boolean): HttpResponse {
    return this.response(headOnly ? 200 : 200, headOnly ? new Uint8Array() : stored.data, {
      "content-length": String(stored.data.byteLength),
      etag: `"${createHash("md5").update(stored.data).digest("hex")}"`,
      "last-modified": stored.lastModified.toUTCString(),
    });
  }

  private listResponse(query: URLSearchParams): HttpResponse {
    const actualPrefix = query.get("prefix") ?? "";
    const delimiter = query.get("delimiter");
    const keys = [...this.objects.keys()].filter((key) => key.startsWith(actualPrefix)).sort();
    const contents: string[] = [];
    const prefixes = new Set<string>();
    for (const key of keys) {
      if (delimiter) {
        const rest = key.slice(actualPrefix.length);
        const index = rest.indexOf(delimiter);
        if (index >= 0) {
          prefixes.add(actualPrefix + rest.slice(0, index + delimiter.length));
          continue;
        }
      }
      contents.push(key);
    }
    const entries: Array<{ type: "object"; key: string } | { type: "prefix"; key: string }> = [
      ...contents.map((key) => ({ type: "object" as const, key })),
      ...[...prefixes].sort().map((key) => ({ type: "prefix" as const, key })),
    ].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const start = Number(query.get("continuation-token") ?? "0") || 0;
    const page = entries.slice(start, start + this.pageSize);
    const truncated = start + page.length < entries.length;
    let body = '<?xml version="1.0" encoding="UTF-8"?><ListBucketResult>';
    body += `<Name>${this.bucket}</Name><Prefix>${escapeXml(actualPrefix)}</Prefix><MaxKeys>1000</MaxKeys>`;
    body += `<IsTruncated>${truncated ? "true" : "false"}</IsTruncated>`;
    if (truncated) body += `<NextContinuationToken>${start + page.length}</NextContinuationToken>`;
    for (const entry of page) {
      if (entry.type === "prefix") {
        body += `<CommonPrefixes><Prefix>${escapeXml(entry.key)}</Prefix></CommonPrefixes>`;
      } else {
        const stored = this.objects.get(entry.key)!;
        const md5Hex = createHash("md5").update(stored.data).digest("hex");
        body += `<Contents><Key>${escapeXml(entry.key)}</Key><LastModified>${stored.lastModified.toISOString()}</LastModified><ETag>"${md5Hex}"</ETag><Size>${stored.data.byteLength}</Size></Contents>`;
      }
    }
    body += "</ListBucketResult>";
    return this.response(200, new TextEncoder().encode(body), { "content-type": "application/xml" });
  }

  async send(request: HttpRequest): Promise<HttpResponse> {
    this.requests.push(request);
    const url = new URL(request.url);
    if (url.hostname !== `${this.bucket}.oss-cn-hangzhou.aliyuncs.com`) {
      throw new Error(`Unexpected OSS host ${url.hostname}`);
    }
    if (request.url.includes(this.secret)) throw new Error("Secret leaked into URL");
    if (!request.headers.Authorization?.startsWith("OSS test-access-key:")) {
      return xmlError(403, "AccessDenied", "missing authorization");
    }
    if (request.headers.Date !== this.now().toUTCString()) {
      return xmlError(403, "RequestTimeTooSkewed", "clock skew");
    }
    if (this.forcedError) {
      const forced = this.forcedError;
      this.forcedError = undefined;
      return xmlError(forced.status, forced.code, forced.message);
    }
    const key = url.pathname
      .replace(/^\/+/, "")
      .split("/")
      .map((segment) => decodeURIComponent(segment))
      .join("/");
    if (request.method === "GET" && url.searchParams.get("list-type") === "2") {
      return this.listResponse(url.searchParams);
    }
    if (request.method === "PUT") {
      if (!request.body) return xmlError(400, "InvalidArgument");
      if (request.headers["Content-MD5"] !== md5Base64(request.body)) {
        return xmlError(400, "InvalidDigest", "Content-MD5 mismatch");
      }
      if (request.headers["x-oss-forbid-overwrite"] === "true" && this.objects.has(key)) {
        return xmlError(409, "FileAlreadyExists");
      }
      this.objects.set(key, { data: request.body, lastModified: this.now() });
      return this.response(200, new Uint8Array(), { etag: `"${createHash("md5").update(request.body).digest("hex")}"` });
    }
    if (request.method === "GET") {
      const stored = this.objects.get(key);
      return stored ? this.objectResponse(key, stored, false) : xmlError(404, "NoSuchKey");
    }
    if (request.method === "HEAD") {
      const stored = this.objects.get(key);
      return stored ? this.objectResponse(key, stored, true) : this.response(404);
    }
    if (request.method === "DELETE") {
      this.objects.delete(key);
      return this.response(204);
    }
    return xmlError(405, "MethodNotAllowed");
  }
}

const config: OssTargetConfig = { kind: "oss", region: "cn-hangzhou", bucket: "example-bucket", prefix: "snap-vault/测试" };
const credential = { accessKeyId: "test-access-key", accessKeySecret: "test-secret-not-in-url" };
const fixedNow = () => new Date("2026-12-19T08:00:00.000Z");

function makeTarget(fake: FakeOss): OssTarget {
  return new OssTarget(config, credential, fake, fixedNow);
}

describe("OSS Signature V1", () => {
  it("builds the documented canonical string with sorted x-oss headers and an independent known signature", () => {
    const stringToSign = buildOssV1StringToSign({
      method: "PUT",
      bucket: "examplebucket",
      objectKey: "nelson",
      headers: {
        Date: "Wed, 28 Dec 2022 09:56:32 GMT",
        "x-oss-meta-magic": "abracadabra",
        "x-oss-meta-author": "alice",
      },
    });
    expect(stringToSign).toBe(
      "PUT\n\n\nWed, 28 Dec 2022 09:56:32 GMT\nx-oss-meta-author:alice\nx-oss-meta-magic:abracadabra\n/examplebucket/nelson",
    );
    expect(signOssV1("yourAccessKeySecret", stringToSign)).toBe("iYvN442Hou61qRkCt2Psz09s0f4=");
  });

  it("includes MD5, content type, x-oss headers and the decoded object path", () => {
    const stringToSign = buildOssV1StringToSign({
      method: "put",
      bucket: "examplebucket",
      objectKey: "vault/测试/a b.bin",
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-MD5": "1B2M2Y8AsgTpgAmY7PhCfg==",
        Date: "Sat, 19 Dec 2026 08:00:00 GMT",
        "x-oss-forbid-overwrite": "true",
      },
    });
    expect(stringToSign).toBe(
      "PUT\n1B2M2Y8AsgTpgAmY7PhCfg==\napplication/octet-stream\nSat, 19 Dec 2026 08:00:00 GMT\nx-oss-forbid-overwrite:true\n/examplebucket/vault/测试/a b.bin",
    );
  });
});

describe("OssTarget with an in-memory OSS transport", () => {
  it("tests the connection by listing, writing, reading back and deleting a probe", async () => {
    const fake = new FakeOss(fixedNow);
    const target = makeTarget(fake);
    expect(target.description).not.toContain("test-access-key");
    expect(target.description).not.toContain(credential.accessKeySecret);
    await target.testConnection();
    expect([...fake.objects.keys()].some((key) => key.includes(".snapvault-probe"))).toBe(false);
    expect(fake.requests.some((request) => request.method === "DELETE")).toBe(true);
    for (const request of fake.requests) {
      expect(JSON.stringify(request.headers)).not.toContain(credential.accessKeySecret);
    }
  });

  it("puts, heads, reads, and deletes a content object under a unicode prefix", async () => {
    const fake = new FakeOss(fixedNow);
    const target = makeTarget(fake);
    const key = "vs-0123456789abcdef01234567/objects/sha256/ab/abcdef";
    const data = new TextEncoder().encode("hello 世界");
    await target.put(key, data);
    expect(fake.objects.has(`snap-vault/测试/${key}`)).toBe(true);
    const head = await target.head(key);
    expect(head).toMatchObject({ key, size: data.byteLength });
    expect(head?.etag).toBe(createHash("md5").update(data).digest("hex"));
    expect(new TextDecoder().decode(await target.get(key))).toBe("hello 世界");
    await target.delete(key);
    expect(await target.head(key)).toBeNull();
    await expect(target.get(key)).rejects.toMatchObject({ code: "TARGET_NOT_FOUND" });
  });

  it("never overwrites an existing object through putIfAbsent", async () => {
    const fake = new FakeOss(fixedNow);
    const target = makeTarget(fake);
    expect(await target.putIfAbsent("vs-abc/marker.json", new TextEncoder().encode("first"))).toBe(true);
    expect(await target.putIfAbsent("vs-abc/marker.json", new TextEncoder().encode("second"))).toBe(false);
    expect(new TextDecoder().decode(fake.objects.get("snap-vault/测试/vs-abc/marker.json")!.data)).toBe("first");
    // A racing conditional write is still refused by OSS itself.
    fake.objects.set("snap-vault/测试/race.json", { data: new TextEncoder().encode("existing"), lastModified: fixedNow() });
    const racing = new OssTarget({ ...config, prefix: "snap-vault/测试" }, credential, fake, fixedNow);
    // Head is made to miss the race once by deleting after the check is bypassed through direct put.
    const originalSend = fake.send.bind(fake);
    let hideHead = true;
    fake.send = async (request: HttpRequest): Promise<HttpResponse> => {
      if (request.method === "HEAD" && hideHead && request.url.endsWith("/race.json")) {
        hideHead = false;
        return { status: 404, headers: {}, body: new Uint8Array() };
      }
      return originalSend(request);
    };
    expect(await racing.putIfAbsent("race.json", new TextEncoder().encode("replacement"))).toBe(false);
    expect(new TextDecoder().decode(fake.objects.get("snap-vault/测试/race.json")!.data)).toBe("existing");
  });

  it("paginates ListObjectsV2 and returns all keys relative to the configured prefix", async () => {
    const fake = new FakeOss(fixedNow);
    fake.pageSize = 2;
    const target = makeTarget(fake);
    const prefix = "vs-0123456789abcdef01234567/snapshots/";
    const names = ["a", "b", "c", "d", "e"].map((letter) => `2026121${letter}T000000000Z-f-abcdef01.json`);
    for (let i = 0; i < names.length; i += 1) {
      await target.put(`${prefix}${names[i]}`, new TextEncoder().encode(`manifest-${i}`));
    }
    const listed = await target.list(prefix);
    expect(listed.map((entry) => entry.key)).toEqual(names.map((name) => `${prefix}${name}`).sort());
    expect(listed.every((entry) => entry.size > 0 && entry.lastModified && entry.etag)).toBe(true);
    const listRequests = fake.requests.filter((request) => new URL(request.url).searchParams.get("list-type") === "2");
    expect(listRequests.length).toBeGreaterThanOrEqual(3);
    expect(fake.requests.some((request) => request.url.includes("continuation-token="))).toBe(true);
  });

  it("discovers top-level backup-set directories with delimiter listing", async () => {
    const fake = new FakeOss(fixedNow);
    const target = makeTarget(fake);
    await target.put("vs-0123456789abcdef01234567/snapvault-set.json", new TextEncoder().encode("{}"));
    await target.put("vs-0123456789abcdef01234567/snapshots/x.json", new TextEncoder().encode("{}"));
    await target.put("vs-aaaaaaaaaaaaaaaaaaaaaaaa/objects/a", new TextEncoder().encode("x"));
    await target.put("not-a-set/file.txt", new TextEncoder().encode("x"));
    expect(await target.listDirs("")).toEqual([
      "not-a-set",
      "vs-0123456789abcdef01234567",
      "vs-aaaaaaaaaaaaaaaaaaaaaaaa",
    ]);
  });

  it("maps OSS permission, signature, conflict, missing-bucket, and rate-limit errors to actionable codes", async () => {
    const fake = new FakeOss(fixedNow);
    const target = makeTarget(fake);
    fake.forcedError = { status: 403, code: "AccessDenied", message: "no PutObject permission" };
    await expect(target.put("x", new Uint8Array([1]))).rejects.toMatchObject({ code: "OSS_FORBIDDEN" });
    fake.forcedError = { status: 403, code: "SignatureDoesNotMatch" };
    await expect(target.get("x")).rejects.toMatchObject({ code: "OSS_SIGNATURE" });
    fake.forcedError = { status: 404, code: "NoSuchBucket" };
    await expect(target.listDirs("")).rejects.toMatchObject({ code: "OSS_BUCKET_NOT_FOUND" });
    fake.forcedError = { status: 429, code: "QpsLimitExceeded" };
    await expect(target.listDirs("")).rejects.toMatchObject({ code: "OSS_RATE_LIMIT" });
    fake.forcedError = { status: 503, code: "ServiceUnavailable" };
    await expect(target.get("x")).rejects.toMatchObject({ code: "OSS_SERVER" });
    fake.forcedError = { status: 409, code: "FileAlreadyExists" };
    await expect(target.put("x", new Uint8Array([1]), { forbidOverwrite: true })).rejects.toMatchObject({
      code: "OSS_PRECONDITION",
    });
  });

  it("rejects insecure custom endpoints and reports network failures without leaking credentials", async () => {
    const fake = new FakeOss(fixedNow);
    expect(() => new OssTarget({ ...config, endpoint: "http://oss-cn-hangzhou.aliyuncs.com" }, credential, fake)).toThrow(
      /HTTPS/,
    );
    const target = new OssTarget({ ...config, endpoint: "https://oss-cn-hangzhou.aliyuncs.com" }, credential, {
      send: async () => {
        throw new Error("socket closed");
      },
    }, fixedNow);
    try {
      await target.put("x", new Uint8Array([1]));
      throw new Error("should have failed");
    } catch (error) {
      expect(errorCode(error)).toBe("OSS_NETWORK");
      expect(String(error)).not.toContain(credential.accessKeySecret);
    }
    expect(() => new OssTarget(config, { accessKeyId: "", accessKeySecret: "" }, fake)).toThrow(/AccessKey/);
  });
});
