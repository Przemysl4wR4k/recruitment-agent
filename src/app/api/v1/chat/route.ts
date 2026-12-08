import Anthropic from "@anthropic-ai/sdk";
import { runAgent } from "@/lib/agent/core";
import { LIMITS } from "@/lib/agent/config";
import { chatRequestSchema, detectInjectionSignals } from "@/lib/agent/guard";
import { verifyBearer } from "@/lib/auth";
import { jsonError, readJsonBody } from "@/lib/http";

// Node.js runtime is the default (Cache Components forbids the `runtime` export).
export const maxDuration = 60;

/**
 * POST /api/v1/chat (programmatic access for agents)
 * Body: { "message": string, "history"?: [{ "role": "user"|"assistant", "content": string }] }
 * Auth: Authorization: Bearer <token>
 */
export async function POST(request: Request) {
  // 1. Kill switch: disable the agent instantly via an env var.
  if (process.env.AGENT_DISABLED === "true") {
    return jsonError(503, "agent_disabled", "The agent is temporarily disabled.");
  }

  // 2. Auth first: unauthenticated requests never reach the model (cheap rejection).
  if (!verifyBearer(request.headers.get("authorization"))) {
    return jsonError(401, "unauthorized", "Missing or invalid bearer token.");
  }

  // 3. Size-capped body, then schema validation.
  const body = await readJsonBody(request, LIMITS.bodyBytes);
  if (!body.ok) return body.response;
  const parsed = chatRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(400, "invalid_request", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }

  const signals = detectInjectionSignals(parsed.data.message);
  if (signals.length > 0) console.warn("[guard] injection signals", { signals });

  try {
    const result = await runAgent(parsed.data);
    return Response.json(
      {
        reply: result.reply,
        model: result.model,
        usage: {
          input_tokens: result.usage.inputTokens,
          output_tokens: result.usage.outputTokens,
          cache_read_tokens: result.usage.cacheReadTokens,
          cost_usd: Number(result.usage.costUsd.toFixed(6)),
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      return jsonError(429, "upstream_rate_limited", "The model provider is busy. Try again shortly.");
    }
    if (err instanceof Anthropic.APIError) {
      console.error("[agent] upstream error", err.status, err.message);
      return jsonError(502, "upstream_error", "The model provider returned an error.");
    }
    console.error("[agent] unexpected error", err);
    return jsonError(500, "internal_error", "Unexpected error.");
  }
}
