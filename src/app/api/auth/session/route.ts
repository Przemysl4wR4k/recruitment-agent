import { readCookie, SESSION_COOKIE, verifySession } from "@/lib/auth";

/** GET /api/auth/session: tells the web UI whether the visitor is signed in. */
export async function GET(request: Request) {
  const sub = verifySession(readCookie(request, SESSION_COOKIE));
  return Response.json({ authenticated: sub !== null }, { headers: { "Cache-Control": "no-store" } });
}
