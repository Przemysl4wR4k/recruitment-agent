/**
 * Minimal A2A (Agent2Agent, protocol 0.3) support: an Agent Card for discovery
 * and the JSON-RPC `message/send` method. Stateless: each message is answered on
 * its own (no task store, no conversation memory on the server).
 */
export const A2A_PROTOCOL_VERSION = "0.3.0";

export function agentCard(origin: string) {
  return {
    protocolVersion: A2A_PROTOCOL_VERSION,
    name: "Przemysław Rak – recruitment agent",
    description:
      "Answers recruiters' questions about Przemysław Rak, a candidate for Forward Deployed Engineer: CV, experience, projects, skills, limitations and availability. Grounded only in his own materials; says so when something is unknown.",
    url: `${origin}/api/a2a`,
    preferredTransport: "JSONRPC",
    version: "1.0.0",
    documentationUrl: `${origin}/api/openapi.json`,
    capabilities: { streaming: false, pushNotifications: false, stateTransitionHistory: false },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain"],
    securitySchemes: {
      bearer: { type: "http", scheme: "bearer", description: "Access token issued by the candidate (pr_…)." },
    },
    security: [{ bearer: [] }],
    skills: [
      {
        id: "candidate-qa",
        name: "Candidate Q&A",
        description: "Questions about the candidate's background, skills, limitations, availability and how this agent was built.",
        tags: ["recruitment", "cv", "candidate"],
        examples: ["What commercial experience does he have?", "Jakie ma ograniczenia?"],
        inputModes: ["text/plain"],
        outputModes: ["text/plain"],
      },
    ],
  };
}

export type JsonRpcId = string | number | null;

export const rpcError = (id: JsonRpcId, code: number, message: string, data?: unknown, status = 200) =>
  Response.json(
    { jsonrpc: "2.0", id, error: { code, message, ...(data === undefined ? {} : { data }) } },
    { status, headers: { "Cache-Control": "no-store" } },
  );

export const rpcResult = (id: JsonRpcId, result: unknown) =>
  Response.json({ jsonrpc: "2.0", id, result }, { headers: { "Cache-Control": "no-store" } });
