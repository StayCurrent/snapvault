import { hmacSha1Base64 } from "../core/codec";

const SUBRESOURCE_NAMES = new Set([
  "acl",
  "uploads",
  "location",
  "cors",
  "logging",
  "website",
  "referer",
  "lifecycle",
  "delete",
  "append",
  "tagging",
  "objectMeta",
  "uploadId",
  "partNumber",
  "security-token",
  "position",
  "img",
  "style",
  "styleName",
  "replication",
  "replicationProgress",
  "replicationLocation",
  "cname",
  "bucketInfo",
  "comp",
  "qos",
  "live",
  "status",
  "vod",
  "startTime",
  "endTime",
  "symlink",
  "x-oss-process",
  "callback",
  "callback-var",
]);

/**
 * Build the OSS Signature Version 1 string to sign.
 *
 * OSS V1 only includes recognized sub-resources in CanonicalizedResource.
 * Listing parameters such as list-type, prefix, delimiter and continuation-token
 * are ordinary query parameters and are deliberately not appended here.
 */
export function buildOssV1StringToSign(options: {
  method: string;
  bucket: string;
  objectKey: string;
  headers: Record<string, string>;
  subresources?: Record<string, string | undefined>;
}): string {
  const lowerHeaders = new Map<string, string>();
  for (const [name, value] of Object.entries(options.headers)) {
    lowerHeaders.set(name.toLowerCase(), value.trim());
  }
  const contentMd5 = lowerHeaders.get("content-md5") ?? "";
  const contentType = lowerHeaders.get("content-type") ?? "";
  const date = lowerHeaders.get("date") ?? "";
  const canonicalHeaders = [...lowerHeaders.entries()]
    .filter(([name]) => name.startsWith("x-oss-"))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}:${value}\n`)
    .join("");

  let resource = `/${options.bucket}/${options.objectKey}`;
  if (options.subresources) {
    const pairs = Object.entries(options.subresources)
      .filter(([name]) => SUBRESOURCE_NAMES.has(name))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, value]) => (value === undefined || value === "" ? name : `${name}=${value}`));
    if (pairs.length > 0) resource += `?${pairs.join("&")}`;
  }
  return `${options.method.toUpperCase()}\n${contentMd5}\n${contentType}\n${date}\n${canonicalHeaders}${resource}`;
}

export function signOssV1(accessKeySecret: string, stringToSign: string): string {
  return hmacSha1Base64(accessKeySecret, stringToSign);
}

export function ossAuthorization(accessKeyId: string, signature: string): string {
  return `OSS ${accessKeyId}:${signature}`;
}

export function encodeOssObjectPath(objectKey: string): string {
  if (objectKey === "") return "";
  return objectKey
    .split("/")
    .map((segment) =>
      encodeURIComponent(segment).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`),
    )
    .join("/");
}
