import { connection } from "next/server";
import { KNOWLEDGE_VERSION } from "@/generated/knowledge";

/** Public liveness probe. Exposes no secrets, only whether the agent is enabled. */
export async function GET() {
  // Evaluate per request (not prerendered at build), so the kill switch state is live.
  await connection();
  return Response.json(
    {
      status: "ok",
      agent: process.env.AGENT_DISABLED === "true" ? "disabled" : "enabled",
      knowledge_version: KNOWLEDGE_VERSION,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
