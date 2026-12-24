import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireStaff, assertSameOrigin, audit } from "@/lib/clients/auth";
import { requirementInclude, toRequirementRow } from "@/lib/clients/queries";
import { canEditRequirement, requirementScopeWhere } from "@/lib/clients/scope";
import { normalizePhone } from "@/lib/clients/phone";
import type { FollowUpRow } from "@/lib/clients/types";

function notFound() {
  return Response.json({ error: "Client not found" }, { status: 404 });
}

/**
 * GET /api/clients/clients/[id] — client profile: identity + every requirement
 * the viewer is authorized to see (with full follow-up history) + a merged
 * chronological timeline (spec §8). No leaks: out-of-scope requirements are
 * simply absent from the response.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const g = await requireStaff();
  if ("res" in g) return g.res;
  const staff = g.staff;
  const { id } = await ctx.params;

  try {
    const client = await db.client.findUnique({
      where: { id },
      include: { createdBy: { select: { id: true, name: true } } },
    });
    if (!client) return notFound();

    const isAdminViewer = staff.role === "ADMIN" || staff.readAll;
    const visibleDirectly = isAdminViewer || client.createdByStaffId === staff.id;
    if (!visibleDirectly) {
      const scoped = await db.requirement.findFirst({
        where: { clientId: id, ...requirementScopeWhere(staff) },
        select: { id: true },
      });
      if (!scoped) return notFound();
    }

    // requirements visible to THIS viewer only
    const reqs = await db.requirement.findMany({
      where: isAdminViewer ? { clientId: id } : { clientId: id, ...requirementScopeWhere(staff) },
      orderBy: { createdAt: "desc" },
      include: {
        ...requirementInclude,
        followUps: {
          orderBy: { createdAt: "desc" },
          include: { createdBy: { select: { id: true, name: true, role: true } } },
        },
      },
    });

    type ReqWithHistory = (typeof reqs)[number];
    const rows = reqs.map((r: ReqWithHistory) => ({
      ...toRequirementRow(r),
      followUps: r.followUps.map(
        (f): FollowUpRow => ({
          id: f.id,
          requirementId: f.requirementId,
          note: f.note,
          outcome: f.outcome,
          dueAt: f.dueAt ? f.dueAt.toISOString() : null,
          completedAt: f.completedAt ? f.completedAt.toISOString() : null,
          createdBy: f.createdBy,
          createdAt: f.createdAt.toISOString(),
        })
      ),
    }));

    // merged chronological timeline (requirement additions + follow-up notes)
    const timeline: { at: string; kind: "requirement" | "followup"; text: string; by: string }[] = [];
    for (const r of reqs) {
      timeline.push({
        at: r.createdAt.toISOString(),
        kind: "requirement",
        text: `New requirement added — ${r.summary}`,
        by: r.createdBy.name,
      });
      for (const f of r.followUps) {
        timeline.push({
          at: f.createdAt.toISOString(),
          kind: "followup",
          text: f.note + (f.outcome ? ` (outcome: ${f.outcome})` : ""),
          by: f.createdBy.name,
        });
      }
    }
    timeline.sort((a, b) => (a.at < b.at ? 1 : -1));

    // client-level edit: admin, or the staff member who can edit every requirement
    let canEditClient = staff.role === "ADMIN";
    if (!canEditClient) {
      const all = await db.requirement.findMany({
        where: { clientId: id },
        select: { createdByStaffId: true, assignedStaffId: true },
      });
      canEditClient =
        all.length > 0 && all.every((r) => canEditRequirement(staff, r));
    }

    return Response.json({
      client: {
        id: client.id,
        code: client.code,
        name: client.name,
        phone: client.phone,
        phoneDisplay: client.phoneDisplay,
        altPhone: client.altPhone,
        altPhoneDisplay: client.altPhoneDisplay,
        archived: client.archived,
        createdAt: client.createdAt.toISOString(),
        createdBy: { id: client.createdBy.id, name: client.createdBy.name },
      },
      requirements: rows,
      timeline,
      canEditClient,
    });
  } catch (e) {
    console.error("clients client GET", e);
    return Response.json({ error: "Could not load the client" }, { status: 500 });
  }
}

/**
 * PATCH /api/clients/clients/[id] — administrator archive/restore + reassign;
 * client name/alternate-phone edit for viewers who may edit all of the
 * client's requirements. Original creator is never overwritten (spec §3).
 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const g = await requireStaff();
  if ("res" in g) return g.res;
  const staff = g.staff;
  const { id } = await ctx.params;

  let body: { name?: string; altPhone?: string | null; archived?: boolean; assignedStaffId?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  try {
    const client = await db.client.findUnique({ where: { id }, select: { id: true, code: true, archived: true } });
    if (!client) return notFound();

    const isAdmin = staff.role === "ADMIN";
    const data: Record<string, unknown> = {};

    if (typeof body.name === "string" && body.name.trim().length >= 2) {
      let canEditClient = isAdmin;
      if (!canEditClient) {
        const all = await db.requirement.findMany({
          where: { clientId: id },
          select: { createdByStaffId: true, assignedStaffId: true },
        });
        canEditClient = all.length > 0 && all.every((r) => canEditRequirement(staff, r));
      }
      if (!canEditClient) {
        return Response.json({ error: "You do not have permission to edit this client" }, { status: 403 });
      }
      data.name = body.name.trim().slice(0, 120);
    }

    if ("altPhone" in body) {
      let canEditClient = isAdmin;
      if (!canEditClient) {
        const all = await db.requirement.findMany({
          where: { clientId: id },
          select: { createdByStaffId: true, assignedStaffId: true },
        });
        canEditClient = all.length > 0 && all.every((r) => canEditRequirement(staff, r));
      }
      if (!canEditClient) {
        return Response.json({ error: "You do not have permission to edit this client" }, { status: 403 });
      }
      if (body.altPhone === null || body.altPhone === "") {
        data.altPhone = null;
        data.altPhoneDisplay = null;
      } else {
        const norm = normalizePhone(body.altPhone);
        if (!norm.ok) return Response.json({ error: norm.error }, { status: 400 });
        data.altPhone = norm.e164;
        data.altPhoneDisplay = norm.display;
      }
    }

    if (typeof body.archived === "boolean") {
      if (!isAdmin) {
        return Response.json({ error: "Only administrators can archive or restore clients" }, { status: 403 });
      }
      data.archived = body.archived;
      data.archivedAt = body.archived ? new Date() : null;
    }

    if (typeof body.assignedStaffId === "string" && body.assignedStaffId) {
      if (!isAdmin) {
        return Response.json({ error: "Only administrators can reassign records" }, { status: 403 });
      }
      const target = await db.staffUser.findUnique({
        where: { id: body.assignedStaffId },
        select: { id: true, active: true },
      });
      if (!target || !target.active) {
        return Response.json({ error: "Target staff account is not active" }, { status: 400 });
      }
      // reassign every requirement of this client; original creator is kept
      await db.requirement.updateMany({ where: { clientId: id }, data: { assignedStaffId: body.assignedStaffId } });
      await audit(staff.id, "REASSIGN", "client", id, { to: body.assignedStaffId, by: staff.name });
    }

    if (Object.keys(data).length) {
      await db.client.update({ where: { id }, data: data as never });
      if (typeof body.archived === "boolean") {
        await audit(staff.id, body.archived ? "CLIENT_ARCHIVE" : "CLIENT_RESTORE", "client", id, {
          code: client.code,
        });
      } else {
        await audit(staff.id, "CLIENT_UPDATE", "client", id, { fields: Object.keys(data) });
      }
    }

    return Response.json({ ok: true });
  } catch (e) {
    console.error("clients client PATCH", e);
    return Response.json({ error: "Could not update the client" }, { status: 500 });
  }
}
