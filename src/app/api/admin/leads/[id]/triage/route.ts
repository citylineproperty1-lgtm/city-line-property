import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/auth";
import { triageLead } from "@/lib/lead-triage";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Re-run the AI triage for one lead (Phase 3).
 * POST /api/admin/leads/<id>/triage → { priority, intent, language, summary }
 */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const result = await triageLead(id);
    if (!result) {
      return NextResponse.json(
        { error: "Lead not found or AI triage could not complete." },
        { status: 404 }
      );
    }
    return NextResponse.json(result);
  } catch (e) {
    console.error("POST /api/admin/leads/[id]/triage", e);
    return NextResponse.json({ error: "AI triage failed — please try again." }, { status: 500 });
  }
}
