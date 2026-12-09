import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { jsonError, readJsonBody } from "@/lib/http";
import { BILLABLE_WHERE } from "@/lib/limits";
import { createAccessToken } from "@/lib/tokens";

/** GET /api/admin/tokens: list tokens with usage (never the raw tokens; they are not stored). */
export async function GET(request: Request) {
  const auth = await requireAdmin(request, { mutating: false });
  if (!auth.ok) return auth.response;

  const prisma = db();
  const tokens = await prisma.accessToken.findMany({ orderBy: { createdAt: "desc" } });
  // Count only real model calls, same as the quota check (rejected attempts are not usage).
  const usage = await prisma.usageEvent.groupBy({
    by: ["tokenId"],
    where: BILLABLE_WHERE,
    _count: { _all: true },
    _sum: { costUsd: true },
    _max: { createdAt: true },
  });
  const byToken = new Map(usage.map((u) => [u.tokenId, u]));

  return Response.json(
    {
      tokens: tokens.map((t) => {
        const u = byToken.get(t.id);
        return {
          id: t.id,
          label: t.label,
          prefix: t.tokenPrefix,
          role: t.role,
          created_at: t.createdAt,
          expires_at: t.expiresAt,
          revoked_at: t.revokedAt,
          max_requests: t.maxRequests,
          requests: u?._count._all ?? 0,
          cost_usd: Number(u?._sum.costUsd ?? 0),
          last_used_at: u?._max.createdAt ?? null,
          active: !t.revokedAt && t.expiresAt > new Date(),
        };
      }),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

const createSchema = z
  .object({
    label: z.string().trim().min(1).max(80),
    role: z.enum(["REVIEWER", "ADMIN"]).default("REVIEWER"),
    expires_in_days: z.number().int().min(1).max(90).default(45),
    max_requests: z.number().int().min(1).max(5000).default(300),
  })
  .strict();

/** POST /api/admin/tokens: create a token. The raw token is returned exactly once. */
export async function POST(request: Request) {
  const auth = await requireAdmin(request, { mutating: true });
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request, 2048);
  if (!body.ok) return body.response;
  const parsed = createSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(400, "invalid_request", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }

  const created = await createAccessToken({
    label: parsed.data.label,
    role: parsed.data.role,
    expiresInDays: parsed.data.expires_in_days,
    maxRequests: parsed.data.max_requests,
  });
  console.info("[admin] token created", { by: auth.admin.id, id: created.id, role: parsed.data.role });

  return Response.json(
    { id: created.id, token: created.rawToken, expires_at: created.expiresAt, note: "Store it now. It cannot be shown again." },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
