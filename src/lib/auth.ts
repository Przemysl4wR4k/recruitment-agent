import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Interim API-token check (will be replaced by DB-backed tokens with expiry and quotas).
 * Tokens are never stored in plain text: API_TOKEN_HASHES holds comma-separated
 * SHA-256 hex digests. Fails closed: with no hashes configured, nobody gets in.
 */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function verifyBearer(authorization: string | null): boolean {
  const configured = (process.env.API_TOKEN_HASHES ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[0-9a-f]{64}$/.test(s));
  if (configured.length === 0) return false;

  const match = /^Bearer\s+(\S{16,256})$/i.exec(authorization ?? "");
  if (!match) return false;

  const candidate = Buffer.from(sha256Hex(match[1]), "hex");
  // Compare against every hash in constant time; don't short-circuit.
  let ok = false;
  for (const h of configured) {
    if (timingSafeEqual(candidate, Buffer.from(h, "hex"))) ok = true;
  }
  return ok;
}
