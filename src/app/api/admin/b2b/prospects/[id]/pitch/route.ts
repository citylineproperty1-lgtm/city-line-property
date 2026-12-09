import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { guardAdmin } from "@/lib/auth";
import { generatePitchEmail } from "@/lib/b2b";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * AI B2B pitch email for one prospect (English, floor-leasing offer).
 * POST /api/admin/b2b/prospects/<id>/pitch → { email, subject, body }
 */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const prospect = await db.b2BProspect.findUnique({
      where: { id },
      select: {
        id: true,
        companyName: true,
        industry: true,
        website: true,
        size: true,
        address: true,
      },
    });
    if (!prospect) return NextResponse.json({ error: "Prospect not found." }, { status: 404 });

    const draft = await generatePitchEmail(prospect);
    return NextResponse.json(draft);
  } catch (e) {
    console.error("POST /api/admin/b2b/prospects/[id]/pitch", e);
    return NextResponse.json(
      { error: "AI pitch could not be generated — please try again." },
      { status: 500 }
    );
  }
}
