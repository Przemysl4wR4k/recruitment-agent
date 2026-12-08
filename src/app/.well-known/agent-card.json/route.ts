import { connection } from "next/server";
import { agentCard } from "@/lib/a2a";

/** A2A discovery: public Agent Card (contains no secrets; calling the agent requires a token). */
export async function GET(request: Request) {
  await connection();
  return Response.json(agentCard(new URL(request.url).origin), {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
