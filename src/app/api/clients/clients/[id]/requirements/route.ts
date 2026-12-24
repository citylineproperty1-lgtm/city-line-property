import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireStaff, assertSameOrigin, audit } from "@/lib/clients/auth";
import { requirementInclude, toRequirementRow } from "@/lib/clients/queries";
import { requirementScopeWhere } from "@/lib/clients/scope";
import { parseClientRequirement, parseDueAt } from "@/lib/clients/validate";

function notFound() {
  return Response.json({ error: "Client not found" }, { status: 404 });
}

/**
 * POST /api/clients/clients/[id]/requirements — add ANOTHER requirement to an
 * existing client (the duplicate-phone alternative, spec §5). Creates one
 * requirement row attributed to the current staff member; the client's
 * identity, creator and history stay untouched.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const g = await requireStaff();
  if ("res" in g) return g.res;
  const staff = g.staff;
  const { id } = await ctx.params;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  try {
    const client = await db.client.findUnique({
      where: { id },
      select: { id: true, code: true, name: true, archived: true, createdByStaffId: true },
    });
    if (!client || client.archived) return notFound();

    const isAdminViewer = staff.role === "ADMIN" || staff.readAll;
    if (!isAdminViewer && client.createdByStaffId !== staff.id) {
      const scoped = await db.requirement.findFirst({
        where: { clientId: id, ...requirementScopeWhere(staff) },
        select: { id: true },
      });
      if (!scoped) return notFound();
    }

    // validate the requirement part only (client identity comes from the URL)
    const parsed = await parseClientRequirement({
      ...body,
      name: client.name,
      phone: client.phone,
      altPhone: "",
    });
    if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });

    const dueAt = parseDueAt(body.dueAt);

    const requirement = await db.requirement.create({
      data: {
        clientId: client.id,
        categoryId: parsed.requirement.categoryId,
        summary: parsed.requirement.summary,
        description: parsed.requirement.description,
        societyId: parsed.requirement.societyId,
        phaseId: parsed.requirement.phaseId,
        blockId: parsed.requirement.blockId,
        locationText: parsed.requirement.locationText,
        sizeMarla: parsed.requirement.sizeMarla,
        sizeSqft: parsed.requirement.sizeSqft,
        budgetMin: parsed.requirement.budgetMin,
        budgetMax: parsed.requirement.budgetMax,
        details: parsed.requirement.details,
        status: parsed.requirement.status,
        assignedStaffId: staff.id,
        createdByStaffId: staff.id,
      },
    });

    if (dueAt) {
      await db.followUp.create({
        data: {
          requirementId: requirement.id,
          note: "Follow-up scheduled when requirement was added",
          dueAt,
          createdByStaffId: staff.id,
        },
      });
      if (!["CLOSED", "NOT_INTERESTED"].includes(requirement.status)) {
        await db.requirement.update({
          where: { id: requirement.id },
          data: { status: "FOLLOW_UP" },
        });
      }
    }

    await audit(staff.id, "REQUIREMENT_CREATE", "requirement", requirement.id, {
      clientCode: client.code,
      addedToExisting: true,
    });

    const full = await db.requirement.findUnique({
      where: { id: requirement.id },
      include: requirementInclude,
    });
    return Response.json(
      { requirement: full ? toRequirementRow(full) : null },
      { status: 201 }
    );
  } catch (e) {
    console.error("clients client add-requirement POST", e);
    return Response.json({ error: "Could not add the requirement" }, { status: 500 });
  }
}
