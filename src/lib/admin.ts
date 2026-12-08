import { authenticateRequest, type AuthedToken } from "./auth";
import { isSameOrigin, jsonError } from "./http";

/**
 * Every admin endpoint goes through this. Admin functions are NEVER exposed
 * without authorisation: an ADMIN-role token is required (Bearer header or web
 * session). Cookie-authenticated state changes also require a same-origin request.
 */
export async function requireAdmin(
  request: Request,
  { mutating }: { mutating: boolean },
): Promise<{ ok: true; admin: AuthedToken } | { ok: false; response: Response }> {
  const usesCookie = !request.headers.get("authorization");
  if (mutating && usesCookie && !isSameOrigin(request)) {
    return { ok: false, response: jsonError(403, "forbidden_origin", "Cross-origin request rejected.") };
  }
  const token = await authenticateRequest(request);
  if (!token) return { ok: false, response: jsonError(401, "unauthorized", "Authentication required.") };
  if (token.role !== "ADMIN") return { ok: false, response: jsonError(403, "forbidden", "Admin role required.") };
  return { ok: true, admin: token };
}
