import { isAgentDisabled } from "@/lib/env";
import { LIMITS } from "@/lib/agent/config";
import { chatRequestSchema } from "@/lib/agent/guard";
import { prepareStream } from "@/lib/agent/service";
import { readCookie, SESSION_COOKIE, verifySession } from "@/lib/auth";
import { isSameOrigin, jsonError, readJsonBody } from "@/lib/http";

export const maxDuration = 60;

/**
 * POST /api/chat: web chat endpoint (session cookie auth, streamed plain-text reply).
 * Same core, guards and limits as the REST API.
 */
export async function POST(request: Request) {
  if (isAgentDisabled()) {
    return jsonError(503, "agent_disabled", "The agent is temporarily disabled.");
  }
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "Cross-origin request rejected.");

  const body = await readJsonBody(request, LIMITS.bodyBytes);
  if (!body.ok) return body.response;

  const token = await verifySession(readCookie(request, SESSION_COOKIE));
  if (!token) return jsonError(401, "unauthorized", "Session missing or expired.");

  const parsed = chatRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(400, "invalid_request", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }

  const prepared = await prepareStream(token, "WEB", parsed.data);
  if (!prepared.ok) return jsonError(prepared.status, prepared.code, prepared.message);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      await prepared.run((chunk) => controller.enqueue(encoder.encode(chunk)));
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
