import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/auth";
import { findProspects } from "@/lib/b2b";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Phase 2 — B2B finder. Runs web searches + AI structuring and stores the
 * new companies as B2BProspect rows (de-duplicated against the database).
 *
 * POST /api/admin/b2b/find   body: { topic?: "it"|"sales"|"office", query?: string }
 * → { found, added, duplicates, prospects, query }
 */
export async function POST(req: NextRequest) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const topic = ["it", "sales", "office"].includes(body?.topic)
      ? (body.topic as string)
      : "it";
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
