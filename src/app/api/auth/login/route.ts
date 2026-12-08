import { z } from "zod";
import { createSession, matchToken, SESSION_COOKIE, SESSION_TTL_SECONDS } from "@/lib/auth";
import { isSameOrigin, jsonError, readJsonBody } from "@/lib/http";

const schema = z.object({ token: z.string().trim().min(1).max(256) }).strict();

/** POST /api/auth/login: exchanges an access token for a short-lived session cookie (web chat). */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "Cross-origin request rejected.");

  const body = await readJsonBody(request, 1024);
  if (!body.ok) return body.response;
  const parsed = schema.safeParse(body.data);

  const hash = parsed.success ? matchToken(parsed.data.token) : null;
  if (!hash) {
    // Uniform slow failure: makes online guessing pointless (tokens are 256-bit anyway).
    await new Promise((r) => setTimeout(r, 600));
    return jsonError(401, "invalid_token", "Invalid access token.");
  }

  const session = createSession(hash);
  if (!session) return jsonError(503, "auth_not_configured", "Sessions are not configured.");

  return new Response(null, {
    status: 204,
    headers: {
      "Set-Cookie": `${SESSION_COOKIE}=${session}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}`,
      "Cache-Control": "no-store",
    },
  });
}
