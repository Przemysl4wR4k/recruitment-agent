import { NextResponse, type NextRequest } from "next/server";

/**
 * Strict Content Security Policy for HTML pages: a fresh nonce per request instead of
 * 'unsafe-inline' for scripts. Next.js reads the nonce from the request's CSP header and
 * attaches it to its own scripts, so an injected <script> without the nonce never runs.
 * 'strict-dynamic' lets those trusted scripts load the app's chunks.
 * API routes are excluded by the matcher; they get a deny-all CSP from next.config.ts.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV !== "production";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Styles stay 'unsafe-inline': React style attributes need it, and CSS cannot run code.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? " ws:" : ""}`,
    // Explicit even where default-src would cover them, so scanners see no implicit fallbacks.
    "frame-src 'none'",
    "worker-src 'self'",
    "media-src 'none'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|\\.well-known).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
