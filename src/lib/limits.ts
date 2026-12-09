import { createHmac } from "node:crypto";
import type { Channel, EventStatus } from "@/generated/prisma/client";
import type { AgentUsage } from "./agent/core";
import { db } from "./db";
import { ENV } from "./settings";

/**
 * Abuse and cost controls, checked BEFORE every model call:
 *  1. per-token rate limit (per minute and per hour)  -> 429
 *  2. per-token lifetime quota                         -> 403
 *  3. per-token daily cost cap                         -> 429
 *  4. global daily cost budget (all tokens together)   -> 503
 * Plus, outside the app: a hard monthly spend limit on the Anthropic workspace.
 * Values come from validated env (src/lib/env.ts, src/lib/settings.ts), so a malformed value fails closed.
 */
export const RATE = {
  perMinute: ENV.RATE_PER_MINUTE,
  perHour: ENV.RATE_PER_HOUR,
  dailyBudgetUsd: ENV.DAILY_BUDGET_USD,
  // One token can use at most this much per UTC day, so a single client (e.g. an
  // automated test run) cannot exhaust the global budget for everyone else.
  tokenDailyBudgetUsd: ENV.TOKEN_DAILY_BUDGET_USD,
  // Brute force against 256-bit tokens is hopeless anyway: this is defence in depth, tuned so a
  // reviewer sharing an office IP with an automated security test is not locked out for long.
  loginFailures: 20,
  loginWindowMinutes: 5,
} as const;

/**
 * Events that count toward the rate windows and the lifetime quota: admitted model calls
 * (in flight or finished) and failed calls the provider still billed. A call the provider
 * rejected before generating anything (ERROR with zero cost) does not use up the quota.
 */
export const BILLABLE_WHERE = {
  OR: [{ status: { in: ["OK", "OUTPUT_BLOCKED"] as EventStatus[] } }, { status: "ERROR" as EventStatus, costUsd: { gt: 0 } }],
};

/**
 * Cost reserved for a call while it runs (a pessimistic estimate of one answer), so calls
 * made at the same moment see each other in the budget. Replaced by the real cost afterwards.
 */
export const RESERVED_COST_USD = 0.05;

/** Postgres advisory lock key that serialises admissions (held for a few milliseconds). */
const ADMISSION_LOCK_KEY = 727_001;

export type LimitVerdict =
  | { ok: true }
  | { ok: false; status: 429 | 403 | 503; code: EventStatus; message: string; retryAfterSeconds?: number };

type Counters = { lastMinute: number; lastHour: number; lifetime: number; globalTodayUsd: number; tokenTodayUsd: number };
type CounterClient = Pick<ReturnType<typeof db>, "usageEvent">;

function startOfUtcDay(): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function secondsUntilUtcMidnight(): number {
  return Math.max(60, Math.ceil((startOfUtcDay().getTime() + 86_400_000 - Date.now()) / 1000));
}

async function readCounters(client: CounterClient, tokenId: string): Promise<Counters> {
  const now = Date.now();
  // Windows count only real model calls: rejected attempts are logged for audit,
  // but they do not extend the lock-out of a client that retries.
  const billable = { tokenId, ...BILLABLE_WHERE };
  const [lastMinute, lastHour, lifetime, todayCost, tokenTodayCost] = await Promise.all([
    client.usageEvent.count({ where: { ...billable, createdAt: { gte: new Date(now - 60_000) } } }),
    client.usageEvent.count({ where: { ...billable, createdAt: { gte: new Date(now - 3_600_000) } } }),
    client.usageEvent.count({ where: billable }),
    client.usageEvent.aggregate({ _sum: { costUsd: true }, where: { createdAt: { gte: startOfUtcDay() } } }),
    client.usageEvent.aggregate({ _sum: { costUsd: true }, where: { tokenId, createdAt: { gte: startOfUtcDay() } } }),
  ]);
  return {
    lastMinute,
    lastHour,
    lifetime,
    globalTodayUsd: Number(todayCost._sum.costUsd ?? 0),
    tokenTodayUsd: Number(tokenTodayCost._sum.costUsd ?? 0),
  };
}

/** Read-only check (no reservation). Model calls go through admitCall instead. */
export async function checkLimits(token: { id: string; maxRequests: number }): Promise<LimitVerdict> {
  return evaluateLimits(token, await readCounters(db(), token.id));
}

/**
 * Atomic admission of one model call: under a Postgres advisory lock, read the counters and,
 * if every limit allows it, insert this call's usage row (with a reserved cost) before the lock
 * is released. Concurrent requests therefore see each other, and N parallel requests cannot
 * all slip under the same limit. Settle the row with settleCall when the call ends; a row that
 * is never settled (e.g. the function was killed) keeps its reserved cost, which errs on the safe side.
 */
export async function admitCall(
  token: { id: string; maxRequests: number },
  meta: { channel: Channel; messageChars: number; injectionSignals: string[] },
): Promise<{ ok: true; eventId: string } | Exclude<LimitVerdict, { ok: true }>> {
  try {
    return await db().$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(${ADMISSION_LOCK_KEY})) AS l`;
        const verdict = evaluateLimits(token, await readCounters(tx, token.id));
        if (!verdict.ok) return verdict;
        const event = await tx.usageEvent.create({
          data: {
            tokenId: token.id,
            channel: meta.channel,
            status: "OK",
            costUsd: RESERVED_COST_USD,
            messageChars: meta.messageChars,
            injectionSignals: meta.injectionSignals,
          },
          select: { id: true },
        });
        return { ok: true as const, eventId: event.id };
      },
      // Admissions queue on the lock; a burst of requests needs more than the 2 s default wait.
      { maxWait: 10_000, timeout: 10_000 },
    );
  } catch (err) {
    // Too many admissions queued at once (a burst): fail closed with a retryable answer, not a 500.
    if ((err as { code?: string }).code === "P2028") {
      return { ok: false, status: 429, code: "RATE_LIMITED", message: "Too many simultaneous requests. Retry in a few seconds.", retryAfterSeconds: 5 };
    }
    throw err;
  }
}

/** Replaces the reservation with what the call really used (zero cost if the provider billed nothing). */
export async function settleCall(
  eventId: string,
  e: { status: EventStatus; usage?: AgentUsage; latencyMs: number },
): Promise<void> {
  try {
    await db().usageEvent.update({
      where: { id: eventId },
      data: {
        status: e.status,
        inputTokens: e.usage?.inputTokens ?? 0,
        outputTokens: e.usage?.outputTokens ?? 0,
        cacheReadTokens: e.usage?.cacheReadTokens ?? 0,
        cacheWriteTokens: e.usage?.cacheWriteTokens ?? 0,
        costUsd: e.usage?.costUsd ?? 0,
        latencyMs: e.latencyMs,
      },
    });
  } catch (err) {
    // The reservation stays in place, so the budget still counts this call (pessimistically).
    console.error("[limits] failed to settle usage event", err);
  }
}

export function evaluateLimits(token: { maxRequests: number }, c: Counters): LimitVerdict {
  const { lastMinute, lastHour, lifetime } = c;
  if (lastMinute >= RATE.perMinute) {
    return { ok: false, status: 429, code: "RATE_LIMITED", message: `Rate limit: max ${RATE.perMinute} requests per minute.`, retryAfterSeconds: 60 };
  }
  if (lastHour >= RATE.perHour) {
    return { ok: false, status: 429, code: "RATE_LIMITED", message: `Rate limit: max ${RATE.perHour} requests per hour.`, retryAfterSeconds: 3600 };
  }
  if (lifetime >= token.maxRequests) {
    return { ok: false, status: 403, code: "QUOTA_EXCEEDED", message: "This access token has used its request quota. Contact the candidate for a new one." };
  }
  if (c.tokenTodayUsd >= RATE.tokenDailyBudgetUsd) {
    return { ok: false, status: 429, code: "RATE_LIMITED", message: "This token's daily cost limit is reached. Try again tomorrow (UTC).", retryAfterSeconds: secondsUntilUtcMidnight() };
  }
  if (c.globalTodayUsd >= RATE.dailyBudgetUsd) {
    return { ok: false, status: 503, code: "BUDGET_EXCEEDED", message: "The agent's daily cost budget is used up. Please try again tomorrow (UTC)." };
  }
  return { ok: true };
}

export async function recordEvent(e: {
  tokenId: string | null;
  channel: Channel;
  status: EventStatus;
  usage?: AgentUsage;
  latencyMs?: number;
  messageChars?: number;
  injectionSignals?: string[];
}): Promise<void> {
  try {
    await db().usageEvent.create({
      data: {
        tokenId: e.tokenId,
        channel: e.channel,
        status: e.status,
        inputTokens: e.usage?.inputTokens ?? 0,
        outputTokens: e.usage?.outputTokens ?? 0,
        cacheReadTokens: e.usage?.cacheReadTokens ?? 0,
        cacheWriteTokens: e.usage?.cacheWriteTokens ?? 0,
        costUsd: e.usage?.costUsd ?? 0,
        latencyMs: e.latencyMs ?? 0,
        messageChars: e.messageChars ?? 0,
        injectionSignals: e.injectionSignals ?? [],
      },
    });
  } catch (err) {
    // Logging must never break the user-facing response.
    console.error("[limits] failed to record usage event", err);
  }
}

// ---------------------------------------------------------------------------
// Login brute-force protection, keyed by a keyed hash of the IP (no raw IPs stored).
// ---------------------------------------------------------------------------

export function clientIpHash(request: Request): string {
  // Client-controlled values must not pick the bucket. On Vercel, x-vercel-forwarded-for is set by
  // the platform. Elsewhere take the RIGHTMOST X-Forwarded-For entry: the one appended by the
  // trusted reverse proxy in front of the app (the leftmost entries can be forged by the client).
  const ip =
    request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "unknown";
  return createHmac("sha256", process.env.SESSION_SECRET ?? "dev").update(ip).digest("hex").slice(0, 32);
}

export async function tooManyFailedLogins(ipHash: string): Promise<boolean> {
  const failures = await db().authAttempt.count({
    where: { ipHash, success: false, createdAt: { gte: new Date(Date.now() - RATE.loginWindowMinutes * 60_000) } },
  });
  return failures >= RATE.loginFailures;
}

export async function recordLogin(ipHash: string, success: boolean): Promise<void> {
  try {
    await db().authAttempt.create({ data: { ipHash, success } });
  } catch (err) {
    console.error("[limits] failed to record auth attempt", err);
  }
}
