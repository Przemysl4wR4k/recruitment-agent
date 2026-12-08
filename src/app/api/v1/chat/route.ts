import { isAgentDisabled } from "@/lib/env";
import { LIMITS } from "@/lib/agent/config";
import { chatRequestSchema } from "@/lib/agent/guard";
import { askAgent } from "@/lib/agent/service";
import { authenticateBearer } from "@/lib/auth";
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
  if (isAgentDisabled()) {
    return jsonError(503, "agent_disabled", "The agent is temporarily disabled.");
  }

  // 2. Size-capped body BEFORE any DB work, so junk is rejected cheaply.
  const body = await readJsonBody(request, LIMITS.bodyBytes);
  if (!body.ok) return body.response;

  // 3. Auth: unauthenticated requests never reach the model.
  const token = await authenticateBearer(request.headers.get("authorization"));
  if (!token) return jsonError(401, "unauthorized", "Missing, invalid, expired or revoked bearer token.");

  // 4. Schema validation.
  const parsed = chatRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonError(400, "invalid_request", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }

  // 5. Limits -> model -> guards -> usage log.
  const out = await askAgent(token, "REST", parsed.data);
  if (!out.ok) {
    const res = jsonError(out.status, out.code, out.message);
    if (out.retryAfterSeconds) res.headers.set("Retry-After", String(out.retryAfterSeconds));
    return res;
  }

  return Response.json(
    {
      reply: out.result.reply,
      model: out.result.model,
      usage: {
        input_tokens: out.result.usage.inputTokens,
        output_tokens: out.result.usage.outputTokens,
        cache_read_tokens: out.result.usage.cacheReadTokens,
        cost_usd: Number(out.result.usage.costUsd.toFixed(6)),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
