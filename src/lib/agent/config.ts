// Central agent configuration. Every limit lives here so it is easy to audit.
import { ENV } from "../settings";

export const MODEL = ENV.ANTHROPIC_MODEL;

/** USD per 1M tokens. Source: Anthropic pricing (first-party API). */
const PRICING: Record<string, { input: number; output: number; cacheWrite: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
};

export const PRICING_MODELS = Object.keys(PRICING);

export function priceFor(model: string) {
  // Unknown model: assume the most expensive known price, so the budget errs on the safe side.
  return PRICING[model] ?? PRICING["claude-opus-5-5"];
}

/** Models with server-side refusal fallback support. */
export const SUPPORTS_FALLBACKS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);

export const LIMITS = {
  /** Max characters in a single user message. */
  messageChars: 1000,
  /** Max previous turns (user+assistant messages) accepted from the client. */
  historyMessages: 12,
  /** Max characters per history message. */
  historyMessageChars: 4000,
  /** Max raw request body size in bytes (checked before JSON parsing). */
  bodyBytes: 32_000,
  /** Output token cap per answer (includes thinking). Keeps each call cheap and bounded. */
  maxOutputTokens: 2048,
} as const;
