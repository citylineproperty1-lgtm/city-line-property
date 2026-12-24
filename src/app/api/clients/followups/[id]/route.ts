import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireStaff, assertSameOrigin, audit } from "@/lib/clients/auth";
import { canEditRequirement, canViewRequirement } from "@/lib/clients/scope";
import { parseDueAt } from "@/lib/clients/validate";

function notFound() {
  return Response.json({ error: "Follow-up not found" }, { status: 404 });
}

/**
 * PATCH /api/clients/followups/[id] — mark a follow-up complete (optionally
 * scheduling the next one) or reschedule it. Spec §8: staff can mark
 * follow-ups complete and schedule another.
 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const g = await requireStaff();
  if ("res" in g) return g.res;
  const { id } = await ctx.params;

  let body: { completed?: boolean; dueAt?: string | null; nextDueAt?: string | null; nextNote?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  try {
    const fu = await db.followUp.findUnique({
      where: { id },
      include: {
        requirement: {
          select: { id: true, createdByStaffId: true, assignedStaffId: true, status: true },
        },
      },
    });
    if (!fu || !canViewRequirement(g.staff, fu.requirement)) return notFound();
    if (!canEditRequirement(g.staff, fu.requirement)) {
      return Response.json({ error: "You do not have permission to update this follow-up" }, { status: 403 });
    }

    const data: { completedAt?: Date | null; dueAt?: Date | null } = {};

    if (body.completed === true) {
      data.completedAt = new Date();
    } else if (body.completed === false) {
      data.completedAt = null; // reopen
    }

    if ("dueAt" in body) {
      if (fu.completedAt) {
        return Response.json({ error: "Completed follow-ups cannot be rescheduled" }, { status: 400 });
      }
      data.dueAt = body.dueAt === null ? null : parseDueAt(body.dueAt);
    }

    const updated = await db.followUp.update({ where: { id }, data });

    // when completing, optionally schedule the next follow-up in one action
    if (body.completed === true && body.nextDueAt) {
      const nextDue = parseDueAt(body.nextDueAt);
      if (nextDue) {
        await db.followUp.create({
          data: {
            requirementId: fu.requirementId,
            note: (body.nextNote || "Next follow-up scheduled").trim().slice(0, 2000),
            dueAt: nextDue,
            createdByStaffId: g.staff.id,
          },
        });
        if (!["CLOSED", "NOT_INTERESTED"].includes(fu.requirement.status)) {
          await db.requirement.update({
            where: { id: fu.requirementId },
            data: { status: "FOLLOW_UP" },
          });
        }
      }
    }

    await audit(g.staff.id, "FOLLOWUP_UPDATE", "followUp", id, {
      completed: body.completed === true,
      rescheduled: "dueAt" in body,
    });

    return Response.json({
      followUp: {
        id: updated.id,
        requirementId: updated.requirementId,
        dueAt: updated.dueAt ? updated.dueAt.toISOString() : null,
        completedAt: updated.completedAt ? updated.completedAt.toISOString() : null,
      },
    });
  } catch (e) {
    console.error("clients followup PATCH", e);
    return Response.json({ error: "Could not update the follow-up" }, { status: 500 });
  }
}
