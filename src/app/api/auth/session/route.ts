import { readCookie, SESSION_COOKIE, verifySession } from "@/lib/auth";

/** GET /api/auth/session: tells the web UI whether the visitor is signed in (and as which role). */
export async function GET(request: Request) {
  const token = await verifySession(readCookie(request, SESSION_COOKIE));
  return Response.json(
    { authenticated: token !== null, role: token?.role ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
