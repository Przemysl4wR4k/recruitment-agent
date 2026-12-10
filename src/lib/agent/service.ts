import Anthropic from "@anthropic-ai/sdk";
import type { Channel } from "@/generated/prisma/client";
import type { AuthedToken } from "../auth";
import { admitCall, recordEvent, settleCall, type LimitVerdict } from "../limits";
import { AgentStreamError, runAgent, runAgentStream, unknownOutcomeUsage, type AgentResult } from "./core";
import { detectInjectionSignals, type ChatRequest } from "./guard";

/**
 * The one entry point every channel (web, REST, MCP, A2A) goes through:
 * limits -> injection signals -> model -> output guard -> usage/cost log.
 * Keeping this in one place means every channel has identical protections.
 */
export type ServiceError = { ok: false; status: number; code: string; message: string; retryAfterSeconds?: number };

function limitError(v: Exclude<LimitVerdict, { ok: true }>): ServiceError {
  return { ok: false, status: v.status, code: v.code.toLowerCase(), message: v.message, retryAfterSeconds: v.retryAfterSeconds };
}

function upstreamError(err: unknown): ServiceError {
  if (err instanceof Anthropic.RateLimitError) {
    return { ok: false, status: 429, code: "upstream_rate_limited", message: "The model provider is busy. Try again shortly." };
  }
  if (err instanceof Anthropic.APIError) {
    console.error("[agent] upstream error", err.status, err.message);
    return { ok: false, status: 502, code: "upstream_error", message: "The model provider returned an error." };
  }
  console.error("[agent] unexpected error", err);
  return { ok: false, status: 500, code: "internal_error", message: "Unexpected error." };
}

type Admission = { ok: true; eventId: string; injectionSignals: string[] } | ServiceError;

/** Atomically reserves one model call within every limit; rejections are logged for audit. */
async function admit(token: AuthedToken, channel: Channel, req: ChatRequest): Promise<Admission> {
  const injectionSignals = detectInjectionSignals(req.message);
  const admitted = await admitCall(token, { channel, messageChars: req.message.length, injectionSignals });
  if (!admitted.ok) {
    await recordEvent({ tokenId: token.id, channel, status: admitted.code, messageChars: req.message.length });
    return limitError(admitted);
  }
  return { ok: true, eventId: admitted.eventId, injectionSignals };
}

export async function askAgent(
  token: AuthedToken,
  channel: Channel,
  req: ChatRequest,
): Promise<{ ok: true; result: AgentResult } | ServiceError> {
  const admission = await admit(token, channel, req);
  if (!admission.ok) return admission;

  const started = Date.now();
  try {
    const result = await runAgent(req);
    await settleCall(admission.eventId, {
      status: result.outputBlocked ? "OUTPUT_BLOCKED" : "OK",
      usage: result.usage,
      latencyMs: Date.now() - started,
    });
    return { ok: true, result };
  } catch (err) {
    // A provider rejection (HTTP error) was not billed: release the reservation. A timeout or a
    // dropped connection may have been billed, so it is counted at its upper bound, not as free.
    const usage = err instanceof Anthropic.APIConnectionError ? unknownOutcomeUsage() : undefined;
    await settleCall(admission.eventId, { status: "ERROR", usage, latencyMs: Date.now() - started });
    return upstreamError(err);
  }
}

/**
 * Streaming variant. The call is admitted before the stream starts (so the caller
 * can still return a proper HTTP error); the returned `run` writes the answer.
 */
export async function prepareStream(
  token: AuthedToken,
  channel: Channel,
  req: ChatRequest,
): Promise<{ ok: true; run: (onText: (chunk: string) => void) => Promise<void> } | ServiceError> {
  const admission = await admit(token, channel, req);
  if (!admission.ok) return admission;

  return {
    ok: true,
    run: async (onText) => {
      const started = Date.now();
      try {
        const outcome = await runAgentStream(req, onText);
        await settleCall(admission.eventId, {
          status: outcome.outputBlocked ? "OUTPUT_BLOCKED" : "OK",
          usage: outcome.usage,
          latencyMs: Date.now() - started,
        });
      } catch (err) {
        // A stream that broke mid-answer still cost money: keep its usage in the budget.
        const usage = err instanceof AgentStreamError ? err.usage : undefined;
        await settleCall(admission.eventId, { status: "ERROR", usage, latencyMs: Date.now() - started });
        upstreamError(err instanceof AgentStreamError ? err.cause : err); // logs
        try {
          onText("\n\n[Błąd połączenia z modelem. Spróbuj ponownie za chwilę. / Model connection error, please retry.]");
        } catch {
          // The client is gone (e.g. it disconnected, which is what ended the stream).
        }
      }
    },
  };
}
