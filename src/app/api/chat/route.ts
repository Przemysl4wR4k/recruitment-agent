import { runAgentStream } from "@/lib/agent/core";
import { LIMITS } from "@/lib/agent/config";
import { chatRequestSchema, detectInjectionSignals } from "@/lib/agent/guard";
import { readCookie, SESSION_COOKIE, verifySession } from "@/lib/auth";
import { isSameOrigin, jsonError, readJsonBody } from "@/lib/http";

export const maxDuration = 60;

/**
 * POST /api/chat: web chat endpoint (session cookie auth, streamed plain-text reply).
 * Same core, guards and limits as the REST API.
 */
export async function POST(request: Request) {
  if (process.env.AGENT_DISABLED === "true") {
    return jsonError(503, "agent_disabled", "The agent is temporarily disabled.");
  }
  if (!isSameOrigin(request)) return jsonError(403, "forbidden_origin", "Cross-origin request rejected.");
  if (!verifySession(readCookie(request, SESSION_COOKIE))) {
    return jsonError(401, "unauthorized", "Session missing or expired.");
  }

  const body = await readJsonBody(request, LIMITS.bodyBytes);
  if (!body.ok) return body.response;
  const parsed = chatRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(400, "invalid_request", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }

  const signals = detectInjectionSignals(parsed.data.message);
  if (signals.length > 0) console.warn("[guard] injection signals", { signals });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        await runAgentStream(parsed.data, (chunk) => controller.enqueue(encoder.encode(chunk)));
      } catch (err) {
        console.error("[agent] stream error", err);
        controller.enqueue(encoder.encode("\n\n[Błąd połączenia z modelem. Spróbuj ponownie za chwilę. / Model connection error, please retry.]"));
      } finally {
        controller.close();
      }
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
