import { isAgentDisabled } from "@/lib/env";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { LIMITS } from "@/lib/agent/config";
import { chatRequestSchema } from "@/lib/agent/guard";
import { askAgent } from "@/lib/agent/service";
import { rpcError, rpcResult, type JsonRpcId } from "@/lib/a2a";
import { authenticateBearer } from "@/lib/auth";
import { jsonError, readJsonBody } from "@/lib/http";

export const maxDuration = 60;

const rpcSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]),
  method: z.string(),
  params: z.unknown().optional(),
});

const sendParamsSchema = z.object({
  message: z.object({
    kind: z.literal("message").optional(),
    role: z.literal("user"),
    messageId: z.string().max(200),
    contextId: z.string().max(200).optional(),
    parts: z.array(z.object({ kind: z.string(), text: z.string().optional() }).loose()).min(1).max(20),
  }).loose(),
}).loose();

/** POST /api/a2a: A2A JSON-RPC endpoint. Supports `message/send` (text parts). */
export async function POST(request: Request) {
  if (isAgentDisabled()) {
    return jsonError(503, "agent_disabled", "The agent is temporarily disabled.");
  }
  const body = await readJsonBody(request, LIMITS.bodyBytes);
  if (!body.ok) return rpcError(null, -32700, "Parse error or body too large.", undefined, 400);

  const token = await authenticateBearer(request.headers.get("authorization"));
  // -32000 (generic server error): -32001 is reserved by A2A for TaskNotFound.
  if (!token) return rpcError(null, -32000, "Unauthorized: missing, invalid, expired or revoked bearer token.", undefined, 401);

  const rpc = rpcSchema.safeParse(body.data);
  if (!rpc.success) return rpcError(null, -32600, "Invalid JSON-RPC request.");
  const id: JsonRpcId = rpc.data.id;

  if (rpc.data.method === "message/stream") return rpcError(id, -32004, "Streaming is not supported. Use message/send.");
  if (rpc.data.method.startsWith("tasks/")) return rpcError(id, -32001, "Task not found: this agent is stateless and answers synchronously.");
  if (rpc.data.method !== "message/send") return rpcError(id, -32601, `Method not found: ${rpc.data.method.slice(0, 60)}`);

  const params = sendParamsSchema.safeParse(rpc.data.params);
  if (!params.success) return rpcError(id, -32602, "Invalid params: expected { message: { role: 'user', messageId, parts: [{ kind: 'text', text }] } }.");

  const text = params.data.message.parts
    .filter((p) => p.kind === "text" && typeof p.text === "string")
    .map((p) => p.text)
    .join("\n")
    .trim();
  if (!text) return rpcError(id, -32005, "Content type not supported: send at least one text part.");

  const req = chatRequestSchema.safeParse({ message: text });
  if (!req.success) return rpcError(id, -32602, `Invalid params: message must be 1–${LIMITS.messageChars} characters.`);

  const out = await askAgent(token, "A2A", req.data);
  if (!out.ok) {
    return rpcError(id, -32000, out.message, { http_status: out.status, code: out.code, retry_after_seconds: out.retryAfterSeconds });
  }

  return rpcResult(id, {
    kind: "message",
    role: "agent",
    messageId: randomUUID(),
    contextId: params.data.message.contextId ?? randomUUID(),
    parts: [{ kind: "text", text: out.result.reply }],
  });
}
