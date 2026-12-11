import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { guardAdmin } from "@/lib/auth";
import { generateFollowUpMessage } from "@/lib/ai-followup";
import type { Lead } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * AI WhatsApp follow-up draft for one lead.
 *
 * POST /api/admin/leads/<id>/ai-message
 * → { message, matches } — a bilingual (Urdu + English) WhatsApp message
 * that references REAL matching inventory; the admin sends it from the
 * owner's own WhatsApp via the wa.me deep link in the CRM panel.
 */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const lead = await db.lead.findUnique({ where: { id } });
    if (!lead) return NextResponse.json({ error: "Lead not found." }, { status: 404 });

    const draft = await generateFollowUpMessage({
      ...lead,
      createdAt: lead.createdAt.toISOString(),
      lastContactedAt: lead.lastContactedAt?.toISOString() ?? null,
    } as unknown as Lead);
    return NextResponse.json(draft);
  } catch (e) {
    console.error("POST /api/admin/leads/[id]/ai-message", e);
    return NextResponse.json(
      { error: "AI message could not be generated — please try again." },
      { status: 500 }
    );
  }
}
