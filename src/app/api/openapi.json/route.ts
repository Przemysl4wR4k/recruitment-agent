import { publicOrigin } from "@/lib/http";
import { connection } from "next/server";
import { LIMITS } from "@/lib/agent/config";

/** OpenAPI 3.1 description of the programmatic interfaces (public; contains no secrets). */
export async function GET(request: Request) {
  await connection();
  const origin = publicOrigin(request);
  const error = { $ref: "#/components/schemas/Error" };
  const errorResponse = (description: string) => ({ description, content: { "application/json": { schema: error } } });

  const spec = {
    openapi: "3.1.0",
    info: {
      title: "Przemysław Rak – recruitment agent API",
      version: "1.0.0",
      description:
        "Ask questions about the candidate. The same agent is also available over MCP (POST /api/mcp, Streamable HTTP, tool `ask_candidate`) and A2A (Agent Card at /.well-known/agent-card.json, JSON-RPC `message/send` at /api/a2a). All interfaces share the same token, limits and protections.",
    },
    servers: [{ url: origin }],
    security: [{ bearer: [] }],
    paths: {
      "/api/v1/chat": {
        post: {
          summary: "Ask the agent a question",
          operationId: "askCandidate",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ChatRequest" },
                example: { message: "What commercial experience does he have?" },
              },
            },
          },
          responses: {
            "200": { description: "Answer", content: { "application/json": { schema: { $ref: "#/components/schemas/ChatResponse" } } } },
            "400": errorResponse("Invalid request body"),
            "401": errorResponse("Missing, invalid, expired or revoked token"),
            "403": errorResponse("Token request quota exhausted"),
            "413": errorResponse("Body too large"),
            "429": {
              ...errorResponse("Rate limited (see Retry-After header)"),
              headers: { "Retry-After": { schema: { type: "integer" }, description: "Seconds to wait" } },
            },
            "502": errorResponse("Model provider error"),
            "503": errorResponse("Agent disabled or daily budget reached"),
          },
        },
      },
      "/api/health": {
        get: {
          summary: "Health check",
          security: [],
          responses: { "200": { description: "Status", content: { "application/json": { schema: { type: "object" } } } } },
        },
      },
    },
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "Access token issued by the candidate (pr_…)." } },
      schemas: {
        ChatRequest: {
          type: "object",
          additionalProperties: false,
          required: ["message"],
          properties: {
            message: { type: "string", minLength: 1, maxLength: LIMITS.messageChars },
            history: {
              type: "array",
              maxItems: LIMITS.historyMessages,
              description: "Optional previous turns (oldest first) for follow-up questions. The server keeps no conversation state.",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["role", "content"],
                properties: {
                  role: { type: "string", enum: ["user", "assistant"] },
                  content: { type: "string", minLength: 1, maxLength: LIMITS.historyMessageMaxChars, description: `Trimmed to ${LIMITS.historyMessageChars} characters on the server.` },
                },
              },
            },
          },
        },
        ChatResponse: {
          type: "object",
          required: ["reply", "model", "usage"],
          properties: {
            reply: { type: "string", description: "Markdown answer, in the language of the question (Polish or English)." },
            model: { type: "string" },
            usage: {
              type: "object",
              properties: {
                input_tokens: { type: "integer" },
                output_tokens: { type: "integer" },
                cache_read_tokens: { type: "integer" },
                cost_usd: { type: "number" },
              },
            },
          },
        },
        Error: {
          type: "object",
          required: ["error"],
          properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } },
        },
      },
    },
  };

  return Response.json(spec, { headers: { "Cache-Control": "public, max-age=300" } });
}
