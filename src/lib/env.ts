import { z } from "zod";

/**
 * Validated configuration from environment variables.
 *
 * Fail closed: a malformed value (e.g. DAILY_BUDGET_USD=abc) must never silently
 * turn a limit off. Without this, Number("abc") is NaN and every "spent >= budget"
 * comparison is false, so the budget would stop working. Instead, src/lib/settings.ts
 * parses at module load and throws, every endpoint that calls the model returns 500,
 * /api/health reports 503 "misconfigured", and the error names the variable (values
 * are never logged). This module itself has no side effects.
 *
 * Secrets (ANTHROPIC_API_KEY, SESSION_SECRET, DATABASE_URL) are not parsed here:
 * they are read where they are used and already fail closed there.
 */
/** Models listed in PRICING (src/lib/agent/config.ts). Kept here to avoid an import cycle; a test checks they match. */
export const PRICED_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;

const unsetIfEmpty =(v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const positive = (fallback: number, int = false) =>
  z.preprocess(
    (v) => {
      const s = unsetIfEmpty(v);
      return s === undefined ? undefined : Number(s);
    },
    (int ? z.number().int() : z.number()).positive().finite().default(fallback),
  );

const schema = z.object({
  // Only models with a known price: an unpriced model would make the cost budget inaccurate.
  ANTHROPIC_MODEL: z.preprocess(unsetIfEmpty, z.enum(PRICED_MODELS).default("claude-opus-5-5")),
  // Public URL when self-hosting behind a reverse proxy (request.url then shows the internal host).
  PUBLIC_ORIGIN: z.preprocess(unsetIfEmpty, z.url({ protocol: /^https?$/ }).transform((u) => new URL(u).origin).optional()),
  RATE_PER_MINUTE: positive(30, true),
  RATE_PER_HOUR: positive(300, true),
  DAILY_BUDGET_USD: positive(3),
  TOKEN_DAILY_BUDGET_USD: positive(1),
});

export type Env = z.infer<typeof schema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration (${problems})`);
  }
  return result.data;
}

/** For the health check: describes a configuration problem without throwing (null = all good). */
export function envProblem(source: Record<string, string | undefined> = process.env): string | null {
  try {
    parseEnv(source);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : "Invalid environment configuration";
  }
}

/** Kill switch, read on every request. Accepts true/1/yes/on in any case, so a typo-ish value still stops the agent. */
export function isAgentDisabled(): boolean {
  return /^(true|1|yes|on)$/i.test((process.env.AGENT_DISABLED ?? "").trim());
}
