import { db } from "@/lib/db";
import { requireStaff } from "@/lib/clients/auth";
import { clientScopeWhere, requirementScopeWhere } from "@/lib/clients/scope";
import { requirementInclude, toRequirementRow } from "@/lib/clients/queries";
import { karachiDayStart } from "@/lib/clients/time";
import type { FollowUpItem } from "@/lib/clients/types";
import type { Prisma } from "@prisma/client";

/** Follow-up include with requirement/client context for dashboard lists. */
const followUpInclude = {
  createdBy: { select: { id: true, name: true, role: true } },
  requirement: {
    select: {
      id: true,
      summary: true,
      status: true,
      createdByStaffId: true,
      assignedStaffId: true,
      client: { select: { id: true, code: true, name: true, phone: true, phoneDisplay: true } },
      category: { select: { name: true, slug: true } },
    },
  },
} satisfies Prisma.FollowUpInclude;

type FollowUpWithCtx = Prisma.FollowUpGetPayload<{ include: typeof followUpInclude }>;

function toFollowUpItem(f: FollowUpWithCtx): FollowUpItem {
  return {
    id: f.id,
    requirementId: f.requirementId,
    note: f.note,
    outcome: f.outcome,
    dueAt: f.dueAt ? f.dueAt.toISOString() : null,
    completedAt: f.completedAt ? f.completedAt.toISOString() : null,
    createdBy: f.createdBy,
    createdAt: f.createdAt.toISOString(),
    requirementSummary: f.requirement.summary,
    requirementStatus: f.requirement.status as FollowUpItem["requirementStatus"],
    client: f.requirement.client,
    category: f.requirement.category,
  };
}

/**
 * GET /api/clients/summary — staff dashboard data, all scoped to the
 * viewer's permissions (spec §4: "category counts must respect access
 * permissions").
 */
export async function GET() {
  const g = await requireStaff();
  if ("res" in g) return g.res;
  const staff = g.staff;

  try {
    const reqScope = requirementScopeWhere(staff);
    const now = new Date();
    const in7d = new Date(now.getTime() + 7 * 86_400_000);

    const [totalClients, activeRequirements, newToday, catGroups, categories, upcomingRows, overdueRows, recentRows] =
      await Promise.all([
        db.client.count({ where: { archived: false, ...clientScopeWhere(staff) } }),
        db.requirement.count({
          where: { AND: [reqScope, { status: { notIn: ["CLOSED", "NOT_INTERESTED"] } }, { client: { archived: false } }] },
        }),
        db.requirement.count({
          where: { AND: [reqScope, { createdAt: { gte: karachiDayStart() } }, { client: { archived: false } }] },
        }),
        db.requirement.groupBy({
          by: ["categoryId"],
          _count: { _all: true },
          where: { AND: [reqScope, { client: { archived: false } }] },
        }),
        db.clientCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true, slug: true } }),
        db.followUp.findMany({
          where: {
            completedAt: null,
            dueAt: { not: null, gte: now, lte: in7d },
            requirement: reqScope,
          },
          orderBy: { dueAt: "asc" },
          take: 10,
          include: followUpInclude,
        }),
        db.followUp.findMany({
          where: {
            completedAt: null,
            dueAt: { not: null, lt: now },
            requirement: reqScope,
          },
          orderBy: { dueAt: "asc" },
          take: 10,
          include: followUpInclude,
        }),
        db.requirement.findMany({
          where: { AND: [reqScope, { client: { archived: false } }] },
          orderBy: { createdAt: "desc" },
          take: 6,
          include: requirementInclude,
        }),
      ]);

    const countByCat = new Map(catGroups.map((r) => [r.categoryId, r._count._all]));
    const categoryCounts = categories.map((c) => ({
      categoryId: c.id,
      name: c.name,
      slug: c.slug,
      count: countByCat.get(c.id) ?? 0,
    }));

    return Response.json({
      totalClients,
      activeRequirements,
      newToday,
      categoryCounts,
      upcoming: upcomingRows.map(toFollowUpItem),
      overdue: overdueRows.map(toFollowUpItem),
      recent: recentRows.map(toRequirementRow),
    });
  } catch (e) {
    console.error("clients summary", e);
    return Response.json({ error: "Could not load dashboard" }, { status: 500 });
  }
}
