import { createHash, createHmac, randomBytes } from "node:crypto";

export const sha256Hex = (input: string | Uint8Array): string =>
  createHash("sha256").update(input).digest("hex");

export const md5Base64 = (input: Uint8Array): string =>
  createHash("md5").update(input).digest("base64");

export const hmacSha1Base64 = (secret: string, input: string): string =>
  createHmac("sha1", secret).update(input, "utf8").digest("base64");

export const randomHex = (bytes = 8): string => randomBytes(bytes).toString("hex");

export const bytesToUtf8 = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);
export const utf8ToBytes = (text: string): Uint8Array => new TextEncoder().encode(text);

/** Copy the exact viewed bytes into an ArrayBuffer accepted by Obsidian's requestUrl. */
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/** Deterministic JSON, with object keys sorted recursively. */
export function stableStringify(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Non-finite numbers are not valid in manifests.");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? "null" : stableStringify(item))).join(",")}]`;
  }
  if (typeof value === "object") {
    const object = value as Record<string, unknown>;
    const entries = Object.keys(object)
      .sort()
      .filter((key) => object[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableStringify(object[key])}`);
    return `{${entries.join(",")}}`;
  }
  throw new TypeError(`Unsupported value in canonical JSON: ${typeof value}`);
}

export function deriveSetId(): string {
  return `vs-${randomHex(12)}`;
}

export function derivePlanId(): string {
  return `plan-${randomHex(8)}`;
}
