import type { TokenRole } from "@/generated/prisma/client";
import { generateRawToken, sha256Hex } from "./auth";
import { db } from "./db";

/** Creates a token and returns the raw value ONCE. Only the hash is stored. */
export async function createAccessToken(input: {
  label: string;
  role: TokenRole;
  expiresInDays: number;
  maxRequests: number;
}): Promise<{ id: string; rawToken: string; expiresAt: Date }> {
  const rawToken = generateRawToken();
  const expiresAt = new Date(Date.now() + input.expiresInDays * 86_400_000);
  const token = await db().accessToken.create({
    data: {
      label: input.label,
      role: input.role,
      tokenHash: sha256Hex(rawToken),
      tokenPrefix: rawToken.slice(0, 7),
      expiresAt,
      maxRequests: input.maxRequests,
    },
  });
  return { id: token.id, rawToken, expiresAt };
}
