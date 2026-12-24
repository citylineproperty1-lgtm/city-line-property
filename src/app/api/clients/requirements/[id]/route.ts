import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireStaff, assertSameOrigin, audit } from "@/lib/clients/auth";
import { requirementInclude, toRequirementRow } from "@/lib/clients/queries";
import { canEditRequirement, canViewRequirement } from "@/lib/clients/scope";
import { REQ_STATUSES } from "@/lib/clients/types";

function notFound() {
  return Response.json({ error: "Record not found" }, { status: 404 });
}

function clean(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** GET /api/clients/requirements/[id] — full record + follow-up history. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const g = await requireStaff();
  if ("res" in g) return g.res;
  const { id } = await ctx.params;

  try {
    const req = await db.requirement.findUnique({
      where: { id },
      include: {
        ...requirementInclude,
        followUps: {
          orderBy: { createdAt: "desc" },
          include: { createdBy: { select: { id: true, name: true, role: true } } },
        },
      },
    });
    if (!req || !canViewRequirement(g.staff, req)) return notFound();

    return Response.json({
      requirement: toRequirementRow(req),
      followUps: req.followUps.map((f) => ({
        id: f.id,
        requirementId: f.requirementId,
        note: f.note,
        outcome: f.outcome,
        dueAt: f.dueAt ? f.dueAt.toISOString() : null,
        completedAt: f.completedAt ? f.completedAt.toISOString() : null,
        createdBy: f.createdBy,
        createdAt: f.createdAt.toISOString(),
      })),
      canEdit: canEditRequirement(g.staff, req),
    });
  } catch (e) {
    console.error("clients requirement GET", e);
    return Response.json({ error: "Could not load record" }, { status: 500 });
  }
}

/** PATCH /api/clients/requirements/[id] — edit when permitted (spec §3/§7). */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const g = await requireStaff();
  if ("res" in g) return g.res;
  const { id } = await ctx.params;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  try {
    const existing = await db.requirement.findUnique({
      where: { id },
      select: { id: true, createdByStaffId: true, assignedStaffId: true, status: true },
    });
    if (!existing || !canViewRequirement(g.staff, existing)) return notFound();
    if (!canEditRequirement(g.staff, existing)) {
      return Response.json({ error: "You do not have permission to edit this record" }, { status: 403 });
    }

    const data: Record<string, unknown> = {};
    const changed: string[] = [];

    if (typeof body.summary === "string" && body.summary.trim().length >= 3) {
      data.summary = clean(body.summary, 300);
      changed.push("summary");
    }
    if (typeof body.description === "string") {
      data.description = clean(body.description, 4000);
      changed.push("description");
    }
    if (typeof body.status === "string" && (REQ_STATUSES as string[]).includes(body.status)) {
      data.status = body.status;
      changed.push("status");
    }
    if (typeof body.locationText === "string") {
      data.locationText = clean(body.locationText, 200);
      changed.push("locationText");
    }
    if (body.categoryId && typeof body.categoryId === "string") {
      const cat = await db.clientCategory.findFirst({
        where: { id: body.categoryId, active: true },
        select: { id: true },
      });
      if (!cat) return Response.json({ error: "Invalid category" }, { status: 400 });
      data.categoryId = body.categoryId;
      changed.push("category");
    }
    // size / budget
    for (const key of ["sizeMarla", "sizeSqft", "budgetMin", "budgetMax"] as const) {
      if (key in body) {
        const n = Number(body[key]);
        if (body[key] === null || body[key] === "") {
          data[key] = null;
          changed.push(key);
        } else if (Number.isFinite(n) && n > 0) {
          data[key] = key === "sizeMarla" ? n : Math.round(n);
          changed.push(key);
        }
      }
    }
    // location hierarchy (block ⊂ phase ⊂ society)
    if ("blockId" in body || "phaseId" in body || "societyId" in body) {
      let blockId = typeof body.blockId === "string" && body.blockId ? body.blockId : null;
      let phaseId = typeof body.phaseId === "string" && body.phaseId ? body.phaseId : null;
      let societyId = typeof body.societyId === "string" && body.societyId ? body.societyId : null;
      if (blockId) {
        const block = await db.block.findUnique({ where: { id: blockId }, select: { phaseId: true } });
        if (!block) return Response.json({ error: "Invalid block" }, { status: 400 });
        phaseId = block.phaseId;
        const phase = await db.phase.findUnique({ where: { id: phaseId }, select: { societyId: true } });
        if (!phase) return Response.json({ error: "Invalid block phase" }, { status: 400 });
        societyId = phase.societyId;
      } else if (phaseId) {
        const phase = await db.phase.findUnique({ where: { id: phaseId }, select: { societyId: true } });
        if (!phase) return Response.json({ error: "Invalid phase" }, { status: 400 });
        societyId = phase.societyId;
      }
      data.blockId = blockId;
      data.phaseId = phaseId;
      data.societyId = societyId;
      changed.push("location");
    }
    if (body.details && typeof body.details === "object" && !Array.isArray(body.details)) {
      const obj: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(body.details as Record<string, unknown>)) {
        if (typeof v === "string") obj[k] = v.slice(0, 200);
        else if (typeof v === "number" || typeof v === "boolean") obj[k] = v;
      }
      data.details = JSON.stringify(obj);
      changed.push("details");
    }
    // reassignment — administrators only (spec §3)
    if (typeof body.assignedStaffId === "string" && body.assignedStaffId) {
      if (g.staff.role !== "ADMIN") {
        return Response.json({ error: "Only administrators can reassign records" }, { status: 403 });
      }
      const target = await db.staffUser.findUnique({ where: { id: body.assignedStaffId }, select: { id: true, active: true } });
      if (!target || !target.active) {
        return Response.json({ error: "Target staff account is not active" }, { status: 400 });
      }
      data.assignedStaffId = body.assignedStaffId;
      changed.push("assignedStaff");
    }

    if (!changed.length) return Response.json({ error: "Nothing to update" }, { status: 400 });

    await db.requirement.update({ where: { id }, data: data as never });
    if (changed.includes("assignedStaff")) {
      await audit(g.staff.id, "REASSIGN", "requirement", id, {
        to: body.assignedStaffId,
        by: g.staff.name,
      });
    } else {
      await audit(g.staff.id, "REQUIREMENT_UPDATE", "requirement", id, { fields: changed });
    }

    const full = await db.requirement.findUnique({ where: { id }, include: requirementInclude });
    return Response.json({ requirement: full ? toRequirementRow(full) : null });
  } catch (e) {
    console.error("clients requirement PATCH", e);
    return Response.json({ error: "Could not update the record" }, { status: 500 });
  }
}
