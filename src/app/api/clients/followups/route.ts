import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/clients/auth";
import { requirementScopeWhere } from "@/lib/clients/scope";
import type { FollowUpItem } from "@/lib/clients/types";
import type { Prisma } from "@prisma/client";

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
 * GET /api/clients/follow-ups — permission-scoped open follow-ups.
 * ?view=overdue (default) | upcoming | all — ?days=N horizon for upcoming.
 */
export async function GET(req: NextRequest) {
  const g = await requireStaff();
  if ("res" in g) return g.res;

  const sp = req.nextUrl.searchParams;
  const view = sp.get("view") || "overdue";
  const days = Math.min(60, Math.max(1, Number(sp.get("days")) || 14));
  const now = new Date();

  const where: Prisma.FollowUpWhereInput = {
    completedAt: null,
    dueAt: { not: null },
    requirement: requirementScopeWhere(g.staff),
  };
  if (view === "overdue") where.dueAt = { not: null, lt: now };
  if (view === "upcoming") where.dueAt = { not: null, gte: now, lte: new Date(now.getTime() + days * 86_400_000) };

  try {
    const rows = await db.followUp.findMany({
      where,
      orderBy: { dueAt: "asc" },
      take: 100,
      include: followUpInclude,
    });
    return Response.json({ rows: rows.map(toFollowUpItem) });
  } catch (e) {
    console.error("clients followups GET", e);
    return Response.json({ error: "Could not load follow-ups" }, { status: 500 });
  }
}
