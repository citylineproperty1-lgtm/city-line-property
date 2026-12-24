import { db } from "@/lib/db";
import { requireDeptAdmin } from "@/lib/clients/auth";
import { karachiDayStart } from "@/lib/clients/time";
import type { AdminOverview } from "@/lib/clients/types";

/** GET /api/clients/admin/overview — department-wide stats (admin only). */
export async function GET() {
  const g = await requireDeptAdmin();
  if ("res" in g) return g.res;

  try {
    const now = new Date();
    const in7d = new Date(now.getTime() + 7 * 86_400_000);
    const notActive = { status: { notIn: ["CLOSED", "NOT_INTERESTED"] } };

    const [
      totalClients,
      archivedClients,
      activeRequirements,
      newToday,
      staffRows,
      categories,
      catGroups,
      overdueFollowUps,
      upcomingFollowUps,
      recordsByStaff,
      followUpsByStaff,
    ] = await Promise.all([
      db.client.count({ where: { archived: false } }),
      db.client.count({ where: { archived: true } }),
      db.requirement.count({ where: { AND: [notActive, { client: { archived: false } }] } }),
      db.requirement.count({
        where: { AND: [{ createdAt: { gte: karachiDayStart() } }, { client: { archived: false } }] },
      }),
      db.staffUser.findMany({
        orderBy: [{ role: "desc" }, { name: "asc" }],
        select: { id: true, name: true, role: true, active: true, lastLoginAt: true },
      }),
      db.clientCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
      db.requirement.groupBy({ by: ["categoryId"], _count: { _all: true }, where: { client: { archived: false } } }),
      db.followUp.count({ where: { completedAt: null, dueAt: { not: null, lt: now } } }),
      db.followUp.count({ where: { completedAt: null, dueAt: { not: null, gte: now, lte: in7d } } }),
      db.requirement.groupBy({ by: ["createdByStaffId"], _count: { _all: true } }),
      db.followUp.groupBy({ by: ["createdByStaffId"], _count: { _all: true } }),
    ]);

    const catCount = new Map(catGroups.map((r) => [r.categoryId, r._count._all]));
    const recBy = new Map(recordsByStaff.map((r) => [r.createdByStaffId, r._count._all]));
    const fuBy = new Map(followUpsByStaff.map((r) => [r.createdByStaffId, r._count._all]));

    const staffActivity = staffRows.map((s) => ({
      id: s.id,
      name: s.name,
      role: (s.role === "ADMIN" ? "ADMIN" : "STAFF") as AdminOverview["staffActivity"][number]["role"],
      active: s.active,
      lastLoginAt: s.lastLoginAt ? s.lastLoginAt.toISOString() : null,
      records: recBy.get(s.id) ?? 0,
      followUps: fuBy.get(s.id) ?? 0,
    }));

    const overview: AdminOverview = {
      totalClients,
      archivedClients,
      activeRequirements,
      newToday,
      staffCount: staffRows.length,
      activeStaff: staffRows.filter((s) => s.active).length,
      categoryCounts: categories.map((c) => ({ name: c.name, count: catCount.get(c.id) ?? 0 })),
      overdueFollowUps,
      upcomingFollowUps,
      staffActivity,
    };
    return Response.json(overview);
  } catch (e) {
    console.error("clients admin overview", e);
    return Response.json({ error: "Could not load the overview" }, { status: 500 });
  }
}
