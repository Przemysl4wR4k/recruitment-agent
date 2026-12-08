import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";

const TOKEN_ID = /^[a-z0-9]{20,32}$/;

/** POST /api/admin/tokens/:id/revoke: revoke a token. Its sessions stop working immediately. */
export async function POST(request: Request, ctx: RouteContext<"/api/admin/tokens/[id]/revoke">) {
  const auth = await requireAdmin(request, { mutating: true });
  if (!auth.ok) return auth.response;

  const { id } = await ctx.params;
  // Token ids are cuids. Validated after auth, so anonymous callers learn nothing.
  if (!TOKEN_ID.test(id)) return jsonError(400, "invalid_id", "Malformed token id.");
  if (id === auth.admin.id) return jsonError(400, "cannot_revoke_self", "Use another admin token to revoke this one.");

  const result = await db().accessToken.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (result.count === 0) return jsonError(404, "not_found", "Token not found or already revoked.");
  console.info("[admin] token revoked", { by: auth.admin.id, id });
  return Response.json({ id, revoked: true }, { headers: { "Cache-Control": "no-store" } });
}
