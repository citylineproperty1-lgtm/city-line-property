import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireStaff, assertSameOrigin, audit } from "@/lib/clients/auth";
import { canEditRequirement, canViewRequirement } from "@/lib/clients/scope";
import { parseDueAt } from "@/lib/clients/validate";

function notFound() {
  return Response.json({ error: "Record not found" }, { status: 404 });
}

/**
 * POST /api/clients/requirements/[id]/followups — append a follow-up note
 * (history is never erased, spec §8). Server timestamp + staff attribution.
 * If a next due date is set, the requirement status becomes FOLLOW_UP.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const g = await requireStaff();
  if ("res" in g) return g.res;
  const { id } = await ctx.params;

  let body: { note?: string; outcome?: string; dueAt?: string };
  try {
    body = (await req.json()) as { note?: string; outcome?: string; dueAt?: string };
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  const note = (body.note || "").trim().slice(0, 2000);
  if (!note) return Response.json({ error: "Follow-up note is required" }, { status: 400 });
  const outcome = (body.outcome || "").trim().slice(0, 500);
  const dueAt = parseDueAt(body.dueAt);

  try {
    const existing = await db.requirement.findUnique({
      where: { id },
      select: { id: true, createdByStaffId: true, assignedStaffId: true, status: true },
    });
    if (!existing || !canViewRequirement(g.staff, existing)) return notFound();
    if (!canEditRequirement(g.staff, existing)) {
      return Response.json({ error: "You do not have permission to add follow-ups to this record" }, { status: 403 });
    }

    const followUp = await db.followUp.create({
      data: {
        requirementId: id,
        note,
        outcome,
        dueAt,
        createdByStaffId: g.staff.id,
      },
    });

    if (dueAt && !["CLOSED", "NOT_INTERESTED"].includes(existing.status)) {
      await db.requirement.update({ where: { id }, data: { status: "FOLLOW_UP" } });
    }

    await audit(g.staff.id, "FOLLOWUP_ADD", "requirement", id, {
      followUpId: followUp.id,
      scheduled: Boolean(dueAt),
    });

    return Response.json(
      {
        followUp: {
          id: followUp.id,
          requirementId: followUp.requirementId,
          note: followUp.note,
          outcome: followUp.outcome,
          dueAt: followUp.dueAt ? followUp.dueAt.toISOString() : null,
          completedAt: null,
          createdBy: { id: g.staff.id, name: g.staff.name, role: g.staff.role },
          createdAt: followUp.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (e) {
    console.error("clients followup POST", e);
    return Response.json({ error: "Could not add the follow-up" }, { status: 500 });
  }
}
