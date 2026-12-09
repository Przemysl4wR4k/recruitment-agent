// Central agent configuration. Every limit lives here so it is easy to audit.
import { ENV } from "../settings";

export const MODEL = ENV.ANTHROPIC_MODEL;

type Price = { input: number; output: number; cacheWrite: number; cacheRead: number };

/** USD per 1M tokens. Source: Anthropic pricing (first-party API). */
const PRICING: Record<string, Price> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  // Server-side refusal fallback targets: a fallback-served answer is billed at these rates.
  "claude-opus-5": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 },
};

/** For a model we cannot identify: the highest rate of every kind, so the budget errs on the safe side. */
const UNKNOWN_PRICE: Price = {
  input: Math.max(...Object.values(PRICING).map((p) => p.input)),
  output: Math.max(...Object.values(PRICING).map((p) => p.output)),
  cacheWrite: Math.max(...Object.values(PRICING).map((p) => p.cacheWrite)),
  cacheRead: Math.max(...Object.values(PRICING).map((p) => p.cacheRead)),
};

export const PRICING_MODELS = Object.keys(PRICING);

/**
 * Price for the model id the API reports. Responses may carry a dated snapshot id
 * (e.g. "claude-sonnet-5-5-20261001"), so match the longest known family prefix.
 */
export function priceFor(model: string): Price {
  if (PRICING[model]) return PRICING[model];
  const family = PRICING_MODELS.filter((k) => model.startsWith(`${k}-`)).sort((a, b) => b.length - a.length)[0];
  return family ? PRICING[family] : UNKNOWN_PRICE;
}

/** Models with server-side refusal fallback support. */
export const SUPPORTS_FALLBACKS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);

export const LIMITS = {
  /** Max characters in a single user message. */
  messageChars: 1000,
  /** Max previous turns (user+assistant messages) accepted from the client. */
  historyMessages: 12,
  /**
   * History messages up to this length are accepted, so a client can send back any answer the
   * agent produced (2048 output tokens is at most ~8 000 characters)...
   */
  historyMessageMaxChars: 12_000,
  /** ...and the server keeps only this many characters of each one, which bounds input cost. */
  historyMessageChars: 4000,
  /** Max raw request body size in bytes (checked before JSON parsing). */
  bodyBytes: 64_000,
  /** Output token cap per answer (includes thinking). Keeps each call cheap and bounded. */
  maxOutputTokens: 2048,
} as const;
