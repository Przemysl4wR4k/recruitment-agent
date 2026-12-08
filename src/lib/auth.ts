import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Interim token store (will be replaced by DB-backed tokens with expiry and quotas).
 * Tokens are never stored in plain text: API_TOKEN_HASHES holds comma-separated
 * SHA-256 hex digests. Fails closed: with no hashes configured, nobody gets in.
 */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function configuredHashes(): string[] {
  return (process.env.API_TOKEN_HASHES ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[0-9a-f]{64}$/.test(s));
}

/** Returns the stored hash matching the token, or null. Constant-time comparison. */
export function matchToken(token: string): string | null {
  if (!/^\S{16,256}$/.test(token)) return null;
  const candidate = Buffer.from(sha256Hex(token), "hex");
  let found: string | null = null;
  for (const h of configuredHashes()) {
    if (timingSafeEqual(candidate, Buffer.from(h, "hex"))) found = h;
  }
  return found;
}

export function verifyBearer(authorization: string | null): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  return match ? matchToken(match[1]) : null;
}

// ---------------------------------------------------------------------------
// Web chat sessions: a signed, short-lived cookie created after the visitor
// enters their access token once. The cookie holds no secret, only the token
// hash prefix (to attribute usage) and an expiry, signed with HMAC-SHA256.
// ---------------------------------------------------------------------------

export const SESSION_COOKIE = "__Host-agent_session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

function sessionSecret(): Buffer | null {
  const s = process.env.SESSION_SECRET ?? "";
  return s.length >= 32 ? Buffer.from(s, "utf8") : null; // fail closed on weak/missing secret
}

function sign(payload: string, secret: Buffer): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSession(tokenHash: string): string | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const payload = Buffer.from(
    JSON.stringify({ sub: tokenHash.slice(0, 16), exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS }),
  ).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

/** Returns the session subject (token hash prefix) or null if invalid/expired. */
export function verifySession(cookieValue: string | undefined): string | null {
  const secret = sessionSecret();
  if (!secret || !cookieValue) return null;
  const [payload, signature] = cookieValue.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { sub?: string; exp?: number };
    if (typeof data.sub !== "string" || typeof data.exp !== "number") return null;
    if (data.exp < Math.floor(Date.now() / 1000)) return null;
    // The token behind the session must still be valid (revocation takes effect immediately).
    if (!configuredHashes().some((h) => h.startsWith(data.sub!))) return null;
    return data.sub;
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return undefined;
}
