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
  loginFailuresPer15Min: 10,
} as const;

/** Statuses that represent a real model call (count toward the lifetime quota). */
const BILLABLE: EventStatus[] = ["OK", "ERROR", "OUTPUT_BLOCKED"];

export type LimitVerdict =
  | { ok: true }
  | { ok: false; status: 429 | 403 | 503; code: EventStatus; message: string; retryAfterSeconds?: number };

function startOfUtcDay(): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function secondsUntilUtcMidnight(): number {
  return Math.max(60, Math.ceil((startOfUtcDay().getTime() + 86_400_000 - Date.now()) / 1000));
}

export async function checkLimits(token: { id: string; maxRequests: number }): Promise<LimitVerdict> {
  const now = Date.now();
  const prisma = db();
  // Windows count only real model calls: rejected attempts are logged for audit,
  // but they do not extend the lock-out of a client that retries.
  const billable = { tokenId: token.id, status: { in: BILLABLE } };
  const [lastMinute, lastHour, lifetime, todayCost, tokenTodayCost] = await Promise.all([
    prisma.usageEvent.count({ where: { ...billable, createdAt: { gte: new Date(now - 60_000) } } }),
    prisma.usageEvent.count({ where: { ...billable, createdAt: { gte: new Date(now - 3_600_000) } } }),
    prisma.usageEvent.count({ where: billable }),
    prisma.usageEvent.aggregate({ _sum: { costUsd: true }, where: { createdAt: { gte: startOfUtcDay() } } }),
    prisma.usageEvent.aggregate({ _sum: { costUsd: true }, where: { tokenId: token.id, createdAt: { gte: startOfUtcDay() } } }),
  ]);

  if (lastMinute >= RATE.perMinute) {
    return { ok: false, status: 429, code: "RATE_LIMITED", message: `Rate limit: max ${RATE.perMinute} requests per minute.`, retryAfterSeconds: 60 };
  }
  if (lastHour >= RATE.perHour) {
    return { ok: false, status: 429, code: "RATE_LIMITED", message: `Rate limit: max ${RATE.perHour} requests per hour.`, retryAfterSeconds: 3600 };
  }
  if (lifetime >= token.maxRequests) {
    return { ok: false, status: 403, code: "QUOTA_EXCEEDED", message: "This access token has used its request quota. Contact the candidate for a new one." };
  }
  if (Number(tokenTodayCost._sum.costUsd ?? 0) >= RATE.tokenDailyBudgetUsd) {
    return { ok: false, status: 429, code: "RATE_LIMITED", message: "This token's daily cost limit is reached. Try again tomorrow (UTC).", retryAfterSeconds: secondsUntilUtcMidnight() };
  }
  const spent = Number(todayCost._sum.costUsd ?? 0);
  if (spent >= RATE.dailyBudgetUsd) {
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
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return createHmac("sha256", process.env.SESSION_SECRET ?? "dev").update(ip).digest("hex").slice(0, 32);
}

export async function tooManyFailedLogins(ipHash: string): Promise<boolean> {
  const failures = await db().authAttempt.count({
    where: { ipHash, success: false, createdAt: { gte: new Date(Date.now() - 15 * 60_000) } },
  });
  return failures >= RATE.loginFailuresPer15Min;
}

export async function recordLogin(ipHash: string, success: boolean): Promise<void> {
  try {
    await db().authAttempt.create({ data: { ipHash, success } });
  } catch (err) {
    console.error("[limits] failed to record auth attempt", err);
  }
}
