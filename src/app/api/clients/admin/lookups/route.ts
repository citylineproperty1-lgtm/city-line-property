import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireDeptAdmin, assertSameOrigin, audit } from "@/lib/clients/auth";

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/**
 * POST/PATCH /api/clients/admin/lookups — manage categories, societies,
 * phases and blocks WITHOUT code changes (spec §6). Deactivation never
 * deletes: existing records keep their references.
 */
export async function POST(req: NextRequest) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const g = await requireDeptAdmin();
  if ("res" in g) return g.res;

  let body: {
    type?: "category" | "society" | "phase" | "block";
    name?: string;
    societyId?: string;
    phaseId?: string;
    kind?: "RESIDENTIAL" | "COMMERCIAL";
    marlaSqft?: number;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  const name = (body.name || "").trim().slice(0, 120);
  if (!name) return Response.json({ error: "Name is required" }, { status: 400 });

  try {
    switch (body.type) {
      case "category": {
        const slug = slugify(name);
        if (!slug) return Response.json({ error: "Could not derive a slug from the name" }, { status: 400 });
        const dup = await db.clientCategory.findFirst({
          where: { OR: [{ name }, { slug }] },
          select: { id: true },
        });
        if (dup) return Response.json({ error: "This category already exists" }, { status: 409 });
        const maxOrder = await db.clientCategory.aggregate({ _max: { sortOrder: true } });
        const row = await db.clientCategory.create({
          data: { name, slug, sortOrder: (maxOrder._max.sortOrder ?? 0) + 1 },
        });
        await audit(g.staff.id, "LOOKUP_CREATE", "category", row.id, { name });
        return Response.json({ lookup: row }, { status: 201 });
      }
      case "society": {
        const dup = await db.society.findUnique({ where: { name }, select: { id: true } });
        if (dup) return Response.json({ error: "This society already exists" }, { status: 409 });
        const marla = Number(body.marlaSqft);
        const row = await db.society.create({
          data: { name, marlaSqft: Number.isFinite(marla) && marla > 0 ? Math.round(marla) : 225 },
        });
        await audit(g.staff.id, "LOOKUP_CREATE", "society", row.id, { name });
        return Response.json({ lookup: row }, { status: 201 });
      }
      case "phase": {
        if (!body.societyId) return Response.json({ error: "Society is required" }, { status: 400 });
        const society = await db.society.findUnique({ where: { id: body.societyId }, select: { id: true } });
        if (!society) return Response.json({ error: "Invalid society" }, { status: 400 });
        const dup = await db.phase.findUnique({
          where: { societyId_name: { societyId: body.societyId, name } },
          select: { id: true },
        });
        if (dup) return Response.json({ error: "This phase already exists in the society" }, { status: 409 });
        const row = await db.phase.create({ data: { name, societyId: body.societyId } });
        await audit(g.staff.id, "LOOKUP_CREATE", "phase", row.id, { name, societyId: body.societyId });
        return Response.json({ lookup: row }, { status: 201 });
      }
      case "block": {
        if (!body.phaseId) return Response.json({ error: "Phase is required" }, { status: 400 });
        const phase = await db.phase.findUnique({ where: { id: body.phaseId }, select: { id: true } });
        if (!phase) return Response.json({ error: "Invalid phase" }, { status: 400 });
        const kind = body.kind === "COMMERCIAL" ? "COMMERCIAL" : "RESIDENTIAL";
        const dup = await db.block.findUnique({
          where: { phaseId_name_kind: { phaseId: body.phaseId, name, kind } },
          select: { id: true },
        });
        if (dup) return Response.json({ error: "This block already exists in the phase" }, { status: 409 });
        const row = await db.block.create({ data: { name, phaseId: body.phaseId, kind } });
        await audit(g.staff.id, "LOOKUP_CREATE", "block", row.id, { name, phaseId: body.phaseId, kind });
        return Response.json({ lookup: row }, { status: 201 });
      }
      default:
        return Response.json({ error: "Unknown lookup type" }, { status: 400 });
    }
  } catch (e) {
    console.error("clients admin lookups POST", e);
    return Response.json({ error: "Could not create the lookup" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const g = await requireDeptAdmin();
  if ("res" in g) return g.res;

  let body: {
    type?: "category" | "society" | "phase" | "block";
    id?: string;
    name?: string;
    active?: boolean;
    marlaSqft?: number;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  if (!body.id || !body.type) return Response.json({ error: "Bad request" }, { status: 400 });

  const data: Record<string, unknown> = {};
  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 120);
  if (typeof body.active === "boolean") data.active = body.active;
  if (body.type === "society" && Number.isFinite(Number(body.marlaSqft)) && Number(body.marlaSqft) > 0) {
    data.marlaSqft = Math.round(Number(body.marlaSqft));
  }
  if (!Object.keys(data).length) return Response.json({ error: "Nothing to update" }, { status: 400 });

  try {
    switch (body.type) {
      case "category":
        if (typeof data.name === "string") {
          const slug = slugify(data.name);
          const dup = await db.clientCategory.findFirst({
            where: { slug, id: { not: body.id } },
            select: { id: true },
          });
          if (dup) return Response.json({ error: "Another category already uses this name" }, { status: 409 });
          data.slug = slug;
        }
        await db.clientCategory.update({ where: { id: body.id }, data: data as never });
        break;
      case "society":
        await db.society.update({ where: { id: body.id }, data: data as never });
        break;
      case "phase":
        await db.phase.update({ where: { id: body.id }, data: data as never });
        break;
      case "block":
        await db.block.update({ where: { id: body.id }, data: data as never });
        break;
      default:
        return Response.json({ error: "Unknown lookup type" }, { status: 400 });
    }
    await audit(g.staff.id, "LOOKUP_UPDATE", body.type, body.id, data);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("clients admin lookups PATCH", e);
    return Response.json({ error: "Could not update the lookup" }, { status: 500 });
  }
}
