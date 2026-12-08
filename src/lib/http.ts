import { ENV } from "./settings";

/** Uniform JSON error shape for every endpoint. */
export function jsonError(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Reads the body with a hard size cap before parsing. The cap is enforced while
 * streaming, so a chunked request without Content-Length cannot make the server
 * buffer more than maxBytes (+ one chunk) before it is rejected.
 */
export async function readJsonBody(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  const tooLarge = () => ({ ok: false as const, response: jsonError(413, "payload_too_large", `Request body exceeds ${maxBytes} bytes.`) });
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return tooLarge();

  const chunks: Uint8Array[] = [];
  let total = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return tooLarge();
      }
      chunks.push(value);
    }
  }
  try {
    return { ok: true, data: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    return { ok: false, response: jsonError(400, "invalid_json", "Body must be valid JSON.") };
  }
}

/** The origin browsers see: PUBLIC_ORIGIN when set (self-hosting behind a proxy), else the request URL. */
export function publicOrigin(request: Request): string {
  return ENV.PUBLIC_ORIGIN ?? new URL(request.url).origin;
}

/** Blocks cross-site browser requests to cookie-authenticated endpoints (CSRF defence in depth). */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") === "same-origin";
  try {
    return new URL(origin).host === new URL(publicOrigin(request)).host;
  } catch {
    return false;
  }
}
