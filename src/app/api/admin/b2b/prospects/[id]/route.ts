import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { guardAdmin } from "@/lib/auth";
import { appendProspectActivity } from "@/lib/prospect-activity";

export const dynamic = "force-dynamic";

const STATUSES = ["NEW", "EMAILED", "REPLIED", "INTERESTED", "MEETING", "NOT_INTERESTED", "CLOSED"];
const STATUS_LABELS: Record<string, string> = {
  NEW: "New",
  EMAILED: "Emailed",
  REPLIED: "Replied",
  INTERESTED: "Interested",
  MEETING: "Meeting",
  NOT_INTERESTED: "Not interested",
  CLOSED: "Closed",
};

/** Update a prospect: status / contact fields / notes / edited pitch draft. */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const body = await req.json();

    const existing = await db.b2BProspect.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Prospect not found." }, { status: 404 });

    const data: Record<string, unknown> = {};
    if (body.status !== undefined) {
      const status = body.status.toString();
      if (!STATUSES.includes(status)) {
        return NextResponse.json({ error: "Invalid status." }, { status: 400 });
      }
      data.status = status;
    }
    for (const field of ["email", "phone", "website", "address", "industry", "size", "notes"] as const) {
      if (body[field] !== undefined) data[field] = body[field]?.toString().slice(0, 300) ?? "";
    }
    if (body.companyName !== undefined && body.companyName?.toString().trim()) {
      data.companyName = body.companyName.toString().trim().slice(0, 120);
    }
    if (body.pitchDraft !== undefined) {
      data.pitchDraft = body.pitchDraft?.toString().slice(0, 4000) ?? null;
    }

    const row = await db.b2BProspect.update({ where: { id }, data });

    if (body.status !== undefined && body.status.toString() !== existing.status) {
      await appendProspectActivity(id, {
        type: "status",
        detail: `${STATUS_LABELS[existing.status] ?? existing.status} → ${
          STATUS_LABELS[body.status.toString()] ?? body.status.toString()
        }`,
      });
    }
    if (body.notes !== undefined && (body.notes?.toString() ?? "") !== (existing.notes ?? "")) {
      await appendProspectActivity(id, { type: "note", detail: "Notes updated" });
    }
    if (
      body.pitchDraft !== undefined &&
      (body.pitchDraft?.toString() ?? "") !== (existing.pitchDraft ?? "")
    ) {
      await appendProspectActivity(id, { type: "pitch", detail: "Pitch draft edited" });
    }

    return NextResponse.json({
      ok: true,
      status: row.status,
      pitchDraft: row.pitchDraft,
      notes: row.notes,
      email: row.email,
    });
  } catch (e) {
    console.error("PATCH /api/admin/b2b/prospects/[id]", e);
    return NextResponse.json({ error: "Could not update prospect." }, { status: 500 });
  }
}

/** Delete a prospect. */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    await db.b2BProspect.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/admin/b2b/prospects/[id]", e);
    return NextResponse.json({ error: "Could not delete prospect." }, { status: 500 });
  }
}
