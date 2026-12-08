import { SESSION_COOKIE } from "@/lib/auth";
import { isSameOrigin, jsonError } from "@/lib/http";

/** POST /api/auth/logout: clears the session cookie. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "Cross-origin request rejected.");
  return new Response(null, {
    status: 204,
    headers: {
      "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
      "Cache-Control": "no-store",
    },
  });
}
