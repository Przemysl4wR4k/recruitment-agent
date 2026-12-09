import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { RATE } from "@/lib/limits";

/** GET /api/admin/usage: today's spend vs budget, status breakdown and recent events (metadata only). */
export async function GET(request: Request) {
  const auth = await requireAdmin(request, { mutating: false });
  if (!auth.ok) return auth.response;

  const prisma = db();
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const [todayAgg, byStatus, injectionCount, recent] = await Promise.all([
    prisma.usageEvent.aggregate({ _sum: { costUsd: true }, _count: { _all: true }, where: { createdAt: { gte: today } } }),
    prisma.usageEvent.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.usageEvent.count({ where: { injectionSignals: { isEmpty: false } } }),
    prisma.usageEvent.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { token: { select: { label: true } } },
    }),
  ]);

  return Response.json(
    {
      today: {
        requests: todayAgg._count._all,
        cost_usd: Number(todayAgg._sum.costUsd ?? 0),
        budget_usd: RATE.dailyBudgetUsd,
      },
      limits: { per_minute: RATE.perMinute, per_hour: RATE.perHour },
      by_status: Object.fromEntries(byStatus.map((s) => [s.status, s._count._all])),
      injection_attempts_total: injectionCount,
      recent: recent.map((e) => ({
        at: e.createdAt,
        token: e.token?.label ?? null,
        channel: e.channel,
        status: e.status,
        cost_usd: Number(e.costUsd),
        latency_ms: e.latencyMs,
        message_chars: e.messageChars,
        injection_signals: e.injectionSignals.length,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
