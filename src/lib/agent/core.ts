import Anthropic from "@anthropic-ai/sdk";
import { LIMITS, MODEL, priceFor, SUPPORTS_FALLBACKS } from "./config";
import { guardOutput, LEAK_FALLBACK, type ChatRequest } from "./guard";
import { CANARY, SYSTEM_PROMPT } from "./prompt";

// Credentials come from ANTHROPIC_API_KEY in the environment (Vercel env var /
// .env.local). Never hardcoded, never sent to clients.
// Timeout x (retries + 1) plus backoff stays under the routes' maxDuration of 60 s, so the
// function is never killed before the usage of a failed call is settled.
const MAX_ATTEMPTS = 2;
const client = new Anthropic({ maxRetries: MAX_ATTEMPTS - 1, timeout: 25_000 });

/**
 * Cost bound for a call whose outcome is unknown (timeout, dropped connection): the provider may
 * have generated, and billed, a full answer on every attempt. Unknown is never assumed to be free.
 */
export function unknownOutcomeUsage(): AgentUsage {
  const p = priceFor(MODEL);
  const perAttempt = (12_000 * p.cacheWrite + LIMITS.maxOutputTokens * p.output) / 1e6;
  return { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: MAX_ATTEMPTS * perAttempt };
}

export type AgentUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
};

export type AgentResult = {
  reply: string;
  model: string;
  stopReason: string | null;
  outputBlocked: boolean;
  usage: AgentUsage;
};

export const REFUSAL_REPLY =
  "Nie mogę pomóc w tej sprawie. Chętnie odpowiem na pytania o Przemka jako kandydata. / I can't help with that, but I'm happy to answer questions about Przemek as a candidate.";

function buildParams(req: ChatRequest): Anthropic.Beta.MessageCreateParamsNonStreaming {
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...req.history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: req.message },
  ];
  // The API requires the conversation to start with a user turn.
  while (messages.length > 0 && messages[0].role !== "user") messages.shift();

  return {
    model: MODEL,
    max_tokens: LIMITS.maxOutputTokens,
    // Short recruiter Q&A: low effort keeps answers fast and cheap.
    output_config: { effort: "low" },
    // Static system prompt + cache_control: the knowledge base is read from cache (~0.05x price).
    system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    messages,
    ...(SUPPORTS_FALLBACKS.has(MODEL)
      ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
      : {}),
  };
}

type TokenCounts = {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

/**
 * Cost of one response. With server-side fallback, every attempt is billed separately and
 * top-level `usage` describes only the last one, so sum `usage.iterations` when present,
 * each at its own model's price. (Any fallback credit is ignored: overcounting is the safe side.)
 */
export function computeUsage(message: Anthropic.Beta.BetaMessage): AgentUsage {
  const u = message.usage;
  const iterations = (u.iterations ?? []).filter(
    (it): it is Anthropic.Beta.BetaMessageIterationUsage | Anthropic.Beta.BetaFallbackMessageIterationUsage =>
      it.type === "message" || it.type === "fallback_message",
  );
  const parts: TokenCounts[] =
    iterations.length > 0 ? iterations.map((it) => ({ ...it, model: it.model ?? message.model })) : [{ ...u, model: message.model }];

  const total: AgentUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0 };
  for (const p of parts) {
    const price = priceFor(p.model);
    const cacheRead = p.cache_read_input_tokens ?? 0;
    const cacheWrite = p.cache_creation_input_tokens ?? 0;
    total.inputTokens += p.input_tokens;
    total.outputTokens += p.output_tokens;
    total.cacheReadTokens += cacheRead;
    total.cacheWriteTokens += cacheWrite;
    total.costUsd +=
      (p.input_tokens * price.input + cacheWrite * price.cacheWrite + cacheRead * price.cacheRead + p.output_tokens * price.output) /
      1_000_000;
  }
  return total;
}

/**
 * Usage of a stream that did not finish (guard abort or connection error). The SDK only
 * updates output_tokens on `message_delta`, so the snapshot can undercount: take the larger
 * of the reported count and a conservative estimate from the text already generated.
 */
function partialUsage(partial: Anthropic.Beta.BetaMessage | undefined, generatedChars: number): AgentUsage {
  const estimatedOutput = Math.ceil(generatedChars / 2); // ~2 chars/token: deliberately pessimistic
  if (!partial) {
    const price = priceFor(MODEL);
    return { inputTokens: 0, outputTokens: estimatedOutput, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: (estimatedOutput * price.output) / 1_000_000 };
  }
  const reported = computeUsage(partial);
  const missing = Math.max(0, estimatedOutput - reported.outputTokens);
  return {
    ...reported,
    outputTokens: reported.outputTokens + missing,
    costUsd: reported.costUsd + (missing * priceFor(partial.model).output) / 1_000_000,
  };
}

/** A stream failure that still carries what the failed call is known to have cost. */
export class AgentStreamError extends Error {
  constructor(
    readonly cause: unknown,
    readonly usage: AgentUsage,
  ) {
    super("Agent stream failed");
  }
}

/**
 * The single agent core used by every interface. It is stateless:
 * the caller passes the conversation history and gets one answer back.
 */
export async function runAgent(req: ChatRequest): Promise<AgentResult> {
  const response = await client.beta.messages.create(buildParams(req));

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
    usage: computeUsage(response),
  };
}

export type StreamOutcome = Omit<AgentResult, "reply"> & { reply: string };

/**
 * Streaming variant for the web chat. Text is forwarded as it arrives, but the
 * last CANARY.length characters are held back, so a leaked canary can never
 * reach the client: if it appears, the stream is cut and a fallback is sent.
 */
export async function runAgentStream(
  req: ChatRequest,
  onText: (chunk: string) => void,
): Promise<StreamOutcome> {
  const stream = client.beta.messages.stream(buildParams(req));
  const holdBack = CANARY.length;
  let buffer = "";
  let emitted = 0;
  let blocked = false;

  let final: Anthropic.Beta.BetaMessage;
  try {
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        buffer += event.delta.text;
        if (guardOutput(buffer).blocked) {
          blocked = true;
          stream.abort();
          break;
        }
        const safeEnd = buffer.length - holdBack;
        if (safeEnd > emitted) {
          onText(buffer.slice(emitted, safeEnd));
          emitted = safeEnd;
        }
      }
    }
    if (!blocked) final = await stream.finalMessage();
  } catch (err) {
    // Connection dropped mid-answer: the tokens generated so far were still billed.
    if (!blocked) throw new AgentStreamError(err, partialUsage(stream.currentMessage, buffer.length));
  }

  // The outcome (and its cost) is fixed before the trailing writes: if the client is gone by
  // then, the write fails but the error still carries the usage of the completed call.
  const writeTail = (chunks: string[], usage: AgentUsage) => {
    try {
      for (const c of chunks) onText(c);
    } catch (err) {
      throw new AgentStreamError(err, usage);
    }
  };

  if (blocked) {
    // The aborted call still cost money: count what was used so far toward the budget.
    const partial = stream.currentMessage;
    const usage = partialUsage(partial, buffer.length);
    writeTail(["\n\n" + LEAK_FALLBACK], usage);
    return { reply: LEAK_FALLBACK, model: partial?.model ?? MODEL, stopReason: "guard_blocked", outputBlocked: true, usage };
  }
  final = final!;
  const usage = computeUsage(final);
  const tail: string[] = [];
  if (final.stop_reason === "refusal") {
    tail.push((emitted > 0 ? "\n\n" : "") + REFUSAL_REPLY);
  } else if (buffer.length > emitted) {
    tail.push(buffer.slice(emitted));
  }
  if (final.stop_reason === "max_tokens") tail.push(" …");
  if (!buffer.trim() && final.stop_reason !== "refusal") tail.push(REFUSAL_REPLY);
  writeTail(tail, usage);

  return { reply: buffer, model: final.model, stopReason: final.stop_reason, outputBlocked: false, usage };
}
