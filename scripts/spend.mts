// Prints total and per-day model spend recorded in the usage log (no secrets, no content).
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
const { db } = await import("../src/lib/db");
const prisma = db();
const total = await prisma.usageEvent.aggregate({ _sum: { costUsd: true }, _count: { _all: true } });
console.log(`all time: $${Number(total._sum.costUsd ?? 0).toFixed(2)} over ${total._count._all} events`);
const rows = await prisma.$queryRaw<{ day: string; usd: number }[]>`
  SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, SUM("costUsd")::float AS usd
  FROM "UsageEvent" GROUP BY 1 ORDER BY 1`;
for (const r of rows) console.log(`${r.day}: $${r.usd.toFixed(2)}`);
process.exit(0);
