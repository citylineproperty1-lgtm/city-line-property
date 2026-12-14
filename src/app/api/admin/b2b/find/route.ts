import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/auth";
import { findProspects, TOPIC_LIST } from "@/lib/b2b";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Phase 2 — B2B finder. Runs web searches (every kind of business: stores,
 * brands, banks, clinics, schools, restaurants, showrooms, IT, BPO...) +
 * AI structuring + website email harvesting and stores the new companies as
 * B2BProspect rows (de-duplicated against the database).
 *
 * Each run is time-boxed (~40s) and covers part of the query pool, so the
 * owner can press "Find companies" again to find more.
 *
 * POST /api/admin/b2b/find   body: { topic?, query? }
 * → { found, added, duplicates, emailsFound, harvestFilled, prospects, query }
 */
export async function POST(req: NextRequest) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const topic = (TOPIC_LIST as readonly string[]).includes(body?.topic)
      ? (body.topic as string)
      : "all";
    const query = (body?.query ?? "").toString().trim().slice(0, 120) || undefined;

    const result = await findProspects(topic, query);
    return NextResponse.json(result);
  } catch (e) {
    console.error("POST /api/admin/b2b/find", e);
    return NextResponse.json(
      { error: "The finder could not complete — please try again." },
      { status: 500 }
    );
  }
}
