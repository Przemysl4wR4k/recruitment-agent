import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { TokenRole } from "@/generated/prisma/client";
import { db } from "./db";

/**
 * Access tokens live in Postgres as SHA-256 hashes only. A token is 256 random
 * bits, so a fast hash is sufficient (no brute-force risk, unlike human passwords).
 * The raw token is shown exactly once at creation.
 */
export type AuthedToken = { id: string; label: string; role: TokenRole; maxRequests: number };

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function generateRawToken(): string {
  return `pr_${randomBytes(32).toString("base64url")}`;
}

/** Looks up an active (not revoked, not expired) token. Hash lookup = constant-time w.r.t. the secret. */
export async function authenticateToken(raw: string): Promise<AuthedToken | null> {
  if (!/^\S{16,256}$/.test(raw)) return null;
  const token = await db().accessToken.findUnique({ where: { tokenHash: sha256Hex(raw) } });
  if (!token || token.revokedAt || token.expiresAt <= new Date()) return null;
  return { id: token.id, label: token.label, role: token.role, maxRequests: token.maxRequests };
}

async function authenticateTokenId(id: string): Promise<AuthedToken | null> {
  const token = await db().accessToken.findUnique({ where: { id } });
  if (!token || token.revokedAt || token.expiresAt <= new Date()) return null;
  return { id: token.id, label: token.label, role: token.role, maxRequests: token.maxRequests };
}

export async function authenticateBearer(authorization: string | null): Promise<AuthedToken | null> {
  const match = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  return match ? authenticateToken(match[1]) : null;
}

// ---------------------------------------------------------------------------
// Web sessions: a signed, short-lived cookie created after the visitor enters
// their access token once. It holds no secret, only the token id and expiry,
// signed with HMAC-SHA256. Every request re-checks the token in the DB, so
// revoking a token ends its sessions immediately.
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

export function createSession(tokenId: string): string | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const payload = Buffer.from(
    JSON.stringify({ sub: tokenId, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS }),
  ).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export async function verifySession(cookieValue: string | undefined): Promise<AuthedToken | null> {
  const secret = sessionSecret();
  if (!secret || !cookieValue) return null;
  const [payload, signature] = cookieValue.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  let data: { sub?: unknown; exp?: unknown };
  try {
    data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof data.sub !== "string" || typeof data.exp !== "number") return null;
  if (data.exp < Math.floor(Date.now() / 1000)) return null;
  return authenticateTokenId(data.sub);
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return undefined;
}

/** Session cookie (web) or Bearer token (API). */
export async function authenticateRequest(request: Request): Promise<AuthedToken | null> {
  if (request.headers.get("authorization")) return authenticateBearer(request.headers.get("authorization"));
  return verifySession(readCookie(request, SESSION_COOKIE));
}
