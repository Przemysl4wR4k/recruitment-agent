// Proves the atomic admission against a real Postgres (run it on the dev database branch):
// many simultaneous requests from one token must never slip past its limits.
// Usage: npx tsx scripts/concurrency-check.mts      (no model calls, costs nothing)
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

const { createAccessToken } = await import("../src/lib/tokens");
const { admitCall, RATE } = await import("../src/lib/limits");
const { db } = await import("../src/lib/db");

const meta = { channel: "REST" as const, messageChars: 1, injectionSignals: [] as string[] };

async function burst(label: string, maxRequests: number, parallel: number) {
  const token = await createAccessToken({ label, role: "REVIEWER", expiresInDays: 1, maxRequests });
  const results = await Promise.all(Array.from({ length: parallel }, () => admitCall({ id: token.id, maxRequests }, meta)));
  const admitted = results.filter((r) => r.ok).length;
  await db().usageEvent.deleteMany({ where: { tokenId: token.id } });
  await db().accessToken.delete({ where: { id: token.id } });
  return admitted;
}

const quota = await burst("Concurrency check: quota", 3, 15);
console.log(`lifetime quota 3, 15 parallel requests -> admitted ${quota} (expected 3)`);
const minute = await burst("Concurrency check: rate", 1000, 20);
console.log(`rate limit ${RATE.perMinute}/min, 20 parallel requests -> admitted ${minute} (expected ${RATE.perMinute})`);
const pass = quota === 3 && minute === RATE.perMinute;
console.log(pass ? "PASS" : "FAIL");
process.exit(pass ? 0 : 1);
