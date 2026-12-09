import { isAgentDisabled } from "@/lib/env";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { LIMITS } from "@/lib/agent/config";
import { chatRequestSchema } from "@/lib/agent/guard";
import { askAgent } from "@/lib/agent/service";
import { authenticateBearer, type AuthedToken } from "@/lib/auth";
import { jsonError } from "@/lib/http";

export const maxDuration = 60;

/**
 * MCP server (Streamable HTTP, stateless, JSON responses).
 * One tool, `ask_candidate`, which goes through the same service as every other
 * channel (limits, guards, cost log). Auth: Authorization: Bearer <token>.
 */
function buildServer(token: AuthedToken) {
  const server = new McpServer({ name: "przemyslaw-rak-recruitment-agent", version: "1.0.0" });

  server.registerTool(
    "ask_candidate",
    {
      title: "Ask about the candidate",
      description:
        "Ask the recruitment agent of Przemysław Rak (candidate for Forward Deployed Engineer) a question about his CV, experience, projects, skills, limitations or availability. Answers are grounded only in his own materials; unknown facts are reported as unknown. Pass earlier turns in `history` for follow-up questions.",
      inputSchema: {
        question: z.string().min(1).max(LIMITS.messageChars).describe("The question, in Polish or English."),
        history: z
          .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(LIMITS.historyMessageMaxChars).describe(`Longer turns are trimmed to ${LIMITS.historyMessageChars} characters.`) }))
          .max(LIMITS.historyMessages)
          .optional()
          .describe("Optional previous turns, oldest first."),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ question, history }) => {
      const parsed = chatRequestSchema.safeParse({ message: question, history: history ?? [] });
      if (!parsed.success) {
        return { isError: true, content: [{ type: "text", text: "Invalid input: " + parsed.error.issues.map((i) => i.message).join("; ") }] };
      }
      const out = await askAgent(token, "MCP", parsed.data);
      if (!out.ok) {
        const retry = out.retryAfterSeconds ? ` Retry after ${out.retryAfterSeconds}s.` : "";
        return { isError: true, content: [{ type: "text", text: `${out.code}: ${out.message}${retry}` }] };
      }
      return { content: [{ type: "text", text: out.result.reply }] };
    },
  );

  return server;
}

export async function POST(request: Request) {
  if (isAgentDisabled()) {
    return jsonError(503, "agent_disabled", "The agent is temporarily disabled.");
  }
  const token = await authenticateBearer(request.headers.get("authorization"));
  if (!token) {
    const res = jsonError(401, "unauthorized", "Missing, invalid, expired or revoked bearer token.");
    res.headers.set("WWW-Authenticate", 'Bearer realm="recruitment-agent"');
    return res;
  }

  const server = buildServer(token);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: every request is self-contained
    enableJsonResponse: true,
    maxRequestBodySize: LIMITS.bodyBytes,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    // Response is fully buffered (JSON mode), so it is safe to close.
    void server.close();
  }
}

// Stateless server: no standalone SSE stream and no sessions to delete.
const notAllowed = () =>
  Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed. Use POST." }, id: null },
    { status: 405, headers: { Allow: "POST" } },
  );
export const GET = notAllowed;
export const DELETE = notAllowed;
