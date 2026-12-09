// Proves the atomic admission against a real Postgres (run it on the dev database branch):
// many simultaneous requests from one token must never slip past its limits.
// Usage: npx tsx scripts/concurrency-check.mts      (no model calls, costs nothing)
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

const { createAccessToken } = await import("../src/lib/tokens");
const { admitCall, RATE, RESERVED_COST_USD } = await import("../src/lib/limits");
const { db } = await import("../src/lib/db");

const meta = { channel: "REST" as const, messageChars: 1, injectionSignals: [] as string[] };

async function burst(label: string, maxRequests: number, parallel: number) {
  const token = await createAccessToken({ label, role: "REVIEWER", expiresInDays: 1, maxRequests });
  const results = await Promise.all(Array.from({ length: parallel }, () => admitCall({ id: token.id, maxRequests }, meta)));
  const admitted = results.filter((r) => r.ok).length;
  const busy = results.filter((r) => !r.ok && r.retryAfterSeconds === 5).length; // queue on the lock was full
  await db().usageEvent.deleteMany({ where: { tokenId: token.id } });
  await db().accessToken.delete({ where: { id: token.id } });
  return { admitted, busy, limited: parallel - admitted - busy };
}

const quota = await burst("Concurrency check: quota", 3, 15);
console.log(`lifetime quota 3, 15 parallel requests -> admitted ${quota.admitted} (expected 3), rejected by limit ${quota.limited}, asked to retry ${quota.busy}`);
// In-flight calls also reserve cost, so the per-token daily cap bounds a burst too.
const byCost = Math.floor(RATE.tokenDailyBudgetUsd / RESERVED_COST_USD + 1e-9);
const expected = Math.min(RATE.perMinute, byCost);
const minute = await burst("Concurrency check: rate", 1000, RATE.perMinute + 12);
console.log(`rate limit ${RATE.perMinute}/min, cost cap ${RATE.tokenDailyBudgetUsd} $ (= ${byCost} reservations), ${RATE.perMinute + 12} parallel requests -> admitted ${minute.admitted} (max ${expected}), rejected by limit ${minute.limited}, asked to retry ${minute.busy}`);
// The safety property: a burst can never get past a limit. (Requests asked to retry are fine.)
const pass = quota.admitted <= 3 && minute.admitted <= expected && (quota.busy > 0 || quota.admitted === 3);
console.log(pass ? "PASS" : "FAIL");
process.exit(pass ? 0 : 1);
