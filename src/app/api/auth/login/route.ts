import { z } from "zod";
import { authenticateToken, createSession, SESSION_COOKIE, SESSION_TTL_SECONDS } from "@/lib/auth";
import { isSameOrigin, jsonError, readJsonBody } from "@/lib/http";
import { clientIpHash, RATE, recordLogin, tooManyFailedLogins } from "@/lib/limits";

const schema = z.object({ token: z.string().trim().min(1).max(256) }).strict();

/** POST /api/auth/login: exchanges an access token for a short-lived session cookie (web chat). */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "Cross-origin request rejected.");

  const body = await readJsonBody(request, 1024);
  if (!body.ok) return body.response;

  const ipHash = clientIpHash(request);
  if (await tooManyFailedLogins(ipHash)) {
    const res = jsonError(429, "too_many_attempts", `Too many failed attempts. Try again in ${RATE.loginWindowMinutes} minutes.`);
    res.headers.set("Retry-After", String(RATE.loginWindowMinutes * 60));
    return res;
  }

  const parsed = schema.safeParse(body.data);
  const token = parsed.success ? await authenticateToken(parsed.data.token) : null;
  await recordLogin(ipHash, token !== null);
  if (!token) {
    await new Promise((r) => setTimeout(r, 500)); // uniform slow failure
    return jsonError(401, "invalid_token", "Invalid, expired or revoked access token.");
  }

  const session = createSession(token.id);
  if (!session) return jsonError(503, "auth_not_configured", "Sessions are not configured.");

  return new Response(null, {
    status: 204,
    headers: {
      "Set-Cookie": `${SESSION_COOKIE}=${session}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}`,
      "Cache-Control": "no-store",
    },
  });
}
