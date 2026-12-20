import { requestUrl } from "obsidian";
import { toArrayBuffer } from "../core/codec";
import { SnapVaultError } from "../core/errors";
import type { HttpRequest, HttpResponse, HttpTransport } from "../targets/http";

/**
 * Uses Obsidian's requestUrl so requests follow the host application's networking
 * behavior rather than relying on renderer CORS. Only desktop is supported by SnapVault.
 */
export class ObsidianHttpTransport implements HttpTransport {
  async send(request: HttpRequest): Promise<HttpResponse> {
    try {
      const response = await requestUrl({
        url: request.url,
        method: request.method,
        headers: request.headers,
        ...(request.body ? { body: toArrayBuffer(request.body) } : {}),
        throw: false,
      });
      return {
        status: response.status,
        headers: response.headers,
        body: new Uint8Array(response.arrayBuffer),
      };
    } catch (error) {
      throw new SnapVaultError("OSS_NETWORK", "无法连接阿里云 OSS，请检查网络和 Endpoint。", { cause: error });
    }
  }
}
