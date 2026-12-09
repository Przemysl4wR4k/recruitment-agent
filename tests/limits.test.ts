import { beforeEach, describe, expect, it, vi } from "vitest";

const count = vi.fn();
const aggregate = vi.fn();
const create = vi.fn();
const update = vi.fn();
const queryRaw = vi.fn();
const calls: string[] = [];
const usageEvent = {
  count: (...a: unknown[]) => (calls.push("count"), count(...a)),
  aggregate: (...a: unknown[]) => (calls.push("aggregate"), aggregate(...a)),
  create: (...a: unknown[]) => (calls.push("create"), create(...a)),
  update,
};
const tx = { usageEvent, $queryRaw: (...a: unknown[]) => (calls.push("lock"), queryRaw(...a)) };
vi.mock("@/lib/db", () => ({
  db: () => ({ usageEvent, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) }),
}));
const { admitCall, checkLimits, settleCall, clientIpHash, RATE, RESERVED_COST_USD, BILLABLE_WHERE } = await import("@/lib/limits");

const token = { id: "t1", maxRequests: 300 };
const meta = { channel: "REST" as const, messageChars: 10, injectionSignals: [] as string[] };
const cost = (usd: number) => ({ _sum: { costUsd: usd } });

/** Mocks the five parallel counter queries, in call order. */
function state({ minute = 0, hour = 0, lifetime = 0, globalUsd = 0, tokenUsd = 0 }) {
  count.mockResolvedValueOnce(minute).mockResolvedValueOnce(hour).mockResolvedValueOnce(lifetime);
  aggregate.mockResolvedValueOnce(cost(globalUsd)).mockResolvedValueOnce(cost(tokenUsd));
}

beforeEach(() => {
  for (const f of [count, aggregate, create, update, queryRaw]) f.mockReset();
  calls.length = 0;
  create.mockResolvedValue({ id: "ev1" });
});

describe("limit verdicts", () => {
  it("allows a fresh token", async () => {
    state({});
    expect(await checkLimits(token)).toEqual({ ok: true });
  });

  it("per-minute limit -> 429 with Retry-After 60", async () => {
    state({ minute: RATE.perMinute });
    expect(await checkLimits(token)).toMatchObject({ ok: false, status: 429, code: "RATE_LIMITED", retryAfterSeconds: 60 });
  });

  it("per-hour limit -> 429 with Retry-After 3600", async () => {
    state({ hour: RATE.perHour });
    expect(await checkLimits(token)).toMatchObject({ ok: false, status: 429, retryAfterSeconds: 3600 });
  });

  it("lifetime quota -> 403", async () => {
    state({ lifetime: token.maxRequests });
    expect(await checkLimits(token)).toMatchObject({ ok: false, status: 403, code: "QUOTA_EXCEEDED" });
  });

  it("per-token daily cost cap -> 429 until UTC midnight", async () => {
    state({ tokenUsd: RATE.tokenDailyBudgetUsd });
    const v = await checkLimits(token);
    expect(v).toMatchObject({ ok: false, status: 429 });
    if (!v.ok) expect(v.retryAfterSeconds).toBeGreaterThanOrEqual(60);
  });

  it("global daily budget -> 503", async () => {
    state({ globalUsd: RATE.dailyBudgetUsd });
    expect(await checkLimits(token)).toMatchObject({ ok: false, status: 503, code: "BUDGET_EXCEEDED" });
  });

  it("rate windows and quota count admitted calls and billed failures only", async () => {
    state({});
    await checkLimits(token);
    for (const [args] of count.mock.calls) {
      expect(args.where.tokenId).toBe("t1");
      expect(args.where.OR).toEqual(BILLABLE_WHERE.OR);
    }
    // A provider rejection (ERROR, zero cost) must not use up the quota.
    expect(BILLABLE_WHERE.OR).toContainEqual({ status: "ERROR", costUsd: { gt: 0 } });
    expect(BILLABLE_WHERE.OR[0].status).toEqual({ in: ["OK", "OUTPUT_BLOCKED"] });
  });
});

describe("admitCall (atomic reservation)", () => {
  it("takes the lock before reading counters, then reserves the call inside the same transaction", async () => {
    state({});
    expect(await admitCall(token, meta)).toEqual({ ok: true, eventId: "ev1" });
    expect(calls[0]).toBe("lock");
    expect(calls.at(-1)).toBe("create");
    expect(create.mock.calls[0][0].data).toMatchObject({ tokenId: "t1", status: "OK", costUsd: RESERVED_COST_USD });
  });

  it("reserves nothing when a limit says no", async () => {
    state({ minute: RATE.perMinute });
    expect(await admitCall(token, meta)).toMatchObject({ ok: false, status: 429 });
    expect(create).not.toHaveBeenCalled();
  });

  it("cost sums include in-flight reservations (no status filter), so parallel calls see each other", async () => {
    state({});
    await admitCall(token, meta);
    for (const [args] of aggregate.mock.calls) {
      expect(args.where.status).toBeUndefined();
      expect(args.where.OR).toBeUndefined();
    }
  });
});

describe("settleCall", () => {
  it("replaces the reservation with the real usage", async () => {
    await settleCall("ev1", { status: "OK", latencyMs: 5, usage: { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4, costUsd: 0.001 } });
    expect(update).toHaveBeenCalledWith({ where: { id: "ev1" }, data: expect.objectContaining({ status: "OK", costUsd: 0.001, outputTokens: 2 }) });
  });

  it("a failure the provider did not bill settles at zero cost", async () => {
    await settleCall("ev1", { status: "ERROR", latencyMs: 5 });
    expect(update.mock.calls[0][0].data).toMatchObject({ status: "ERROR", costUsd: 0 });
  });

  it("never throws: if the update fails, the reservation stays (pessimistic)", async () => {
    update.mockRejectedValueOnce(new Error("db down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(settleCall("ev1", { status: "OK", latencyMs: 1 })).resolves.toBeUndefined();
    spy.mockRestore();
  });
});

describe("clientIpHash", () => {
  const r = (headers: Record<string, string>) => new Request("https://x.test", { headers });

  it("never returns the raw IP and is stable per IP", () => {
    const h = clientIpHash(r({ "x-vercel-forwarded-for": "203.0.113.7" }));
    expect(h).toMatch(/^[0-9a-f]{32}$/);
    expect(h).not.toContain("203");
    expect(clientIpHash(r({ "x-vercel-forwarded-for": "203.0.113.7" }))).toBe(h);
    expect(clientIpHash(r({ "x-vercel-forwarded-for": "203.0.113.8" }))).not.toBe(h);
  });

  it("ignores forged leftmost X-Forwarded-For entries (uses the proxy-appended rightmost one)", () => {
    const real = clientIpHash(r({ "x-forwarded-for": "198.51.100.9" }));
    expect(clientIpHash(r({ "x-forwarded-for": "1.1.1.1, 198.51.100.9" }))).toBe(real);
    expect(clientIpHash(r({ "x-forwarded-for": "2.2.2.2, 198.51.100.9" }))).toBe(real);
  });

  it("prefers the platform header over X-Forwarded-For", () => {
    expect(clientIpHash(r({ "x-vercel-forwarded-for": "203.0.113.7", "x-forwarded-for": "9.9.9.9" }))).toBe(
      clientIpHash(r({ "x-vercel-forwarded-for": "203.0.113.7" })),
    );
  });
});
