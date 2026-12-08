import { beforeEach, describe, expect, it, vi } from "vitest";

const count = vi.fn();
const aggregate = vi.fn();
vi.mock("@/lib/db", () => ({ db: () => ({ usageEvent: { count, aggregate } }) }));
const { checkLimits, clientIpHash, RATE } = await import("@/lib/limits");

const token = { id: "t1", maxRequests: 300 };
const cost = (usd: number) => ({ _sum: { costUsd: usd } });

/** Mocks the five parallel queries in checkLimits, in call order. */
function state({ minute = 0, hour = 0, lifetime = 0, globalUsd = 0, tokenUsd = 0 }) {
  count.mockResolvedValueOnce(minute).mockResolvedValueOnce(hour).mockResolvedValueOnce(lifetime);
  aggregate.mockResolvedValueOnce(cost(globalUsd)).mockResolvedValueOnce(cost(tokenUsd));
}

beforeEach(() => {
  count.mockReset();
  aggregate.mockReset();
});

describe("checkLimits", () => {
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

  it("rate windows and quota count only real model calls", async () => {
    state({});
    await checkLimits(token);
    for (const [args] of count.mock.calls) {
      expect(args.where.status).toEqual({ in: ["OK", "ERROR", "OUTPUT_BLOCKED"] });
      expect(args.where.tokenId).toBe("t1");
    }
  });
});

describe("clientIpHash", () => {
  it("never returns the raw IP and is stable per IP", () => {
    const r = (ip: string) => new Request("https://x.test", { headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } });
    const h = clientIpHash(r("203.0.113.7"));
    expect(h).toMatch(/^[0-9a-f]{32}$/);
    expect(h).not.toContain("203");
    expect(clientIpHash(r("203.0.113.7"))).toBe(h);
    expect(clientIpHash(r("203.0.113.8"))).not.toBe(h);
  });
});
