import Anthropic from "@anthropic-ai/sdk";
import { LIMITS, MODEL, priceFor, SUPPORTS_FALLBACKS } from "./config";
import { guardOutput, type ChatRequest } from "./guard";
import { SYSTEM_PROMPT } from "./prompt";

// Credentials come from ANTHROPIC_API_KEY in the environment (Vercel env var /
// .env.local). Never hardcoded, never sent to clients.
const client = new Anthropic({ maxRetries: 2, timeout: 45_000 });

export type AgentResult = {
  reply: string;
  model: string;
  stopReason: string | null;
  outputBlocked: boolean;
  usage: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    costUsd: number;
  };
};

const REFUSAL_REPLY =
  "Nie mogę pomóc w tej sprawie. Chętnie odpowiem na pytania o Przemka jako kandydata. / I can't help with that, but I'm happy to answer questions about Przemek as a candidate.";

/**
 * The single agent core used by every interface. It is stateless:
 * the caller passes the conversation history and gets one answer back.
 */
export async function runAgent(req: ChatRequest): Promise<AgentResult> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...req.history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: req.message },
  ];
  // The API requires the conversation to start with a user turn.
  while (messages.length > 0 && messages[0].role !== "user") messages.shift();

  const useFallbacks = SUPPORTS_FALLBACKS.has(MODEL);

  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: LIMITS.maxOutputTokens,
    // Short recruiter Q&A: low effort keeps answers fast and cheap.
    output_config: { effort: "low" },
    system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    messages,
    ...(useFallbacks
      ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
      : {}),
  });

  const usage = response.usage;
  const price = priceFor(response.model);
  const cacheRead = usage.cache_read_input_tokens ?? 0;
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const costUsd =
    (usage.input_tokens * price.input +
      cacheWrite * price.cacheWrite +
      cacheRead * price.cacheRead +
      usage.output_tokens * price.output) /
    1_000_000;

  let reply: string;
  if (response.stop_reason === "refusal") {
    reply = REFUSAL_REPLY;
  } else {
    reply = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (response.stop_reason === "max_tokens") reply += " …";
    if (!reply) reply = REFUSAL_REPLY;
  }

  const guarded = guardOutput(reply);

  return {
    reply: guarded.text,
    model: response.model,
    stopReason: response.stop_reason,
    outputBlocked: guarded.blocked,
    usage: {
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
      cacheReadTokens: cacheRead,
      cacheWriteTokens: cacheWrite,
      costUsd,
    },
  };
}
