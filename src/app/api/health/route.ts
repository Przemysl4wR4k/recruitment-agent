import { connection } from "next/server";
import { KNOWLEDGE_VERSION } from "@/generated/knowledge";
import { envProblem, isAgentDisabled } from "@/lib/env";

/**
 * Public liveness probe. Exposes no secrets: whether the agent is enabled and,
 * if the configuration is invalid, which variable is wrong (never its value).
 */
export async function GET() {
  // Evaluate per request (not prerendered at build), so the kill switch state is live.
  await connection();
  const problem = envProblem();
  return Response.json(
    {
      status: problem ? "misconfigured" : "ok",
      agent: problem || isAgentDisabled() ? "disabled" : "enabled",
      knowledge_version: KNOWLEDGE_VERSION,
      ...(problem ? { problem } : {}),
    },
    { status: problem ? 503 : 200, headers: { "Cache-Control": "no-store" } },
  );
}
