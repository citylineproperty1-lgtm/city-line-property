import { NextResponse } from "next/server";
import { guardAdmin } from "@/lib/auth";
import { harvestMissingEmails } from "@/lib/b2b";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * "Fill missing emails" — opens the websites of pipeline companies that have
 * no email yet and pulls a real address (info@ / contact@ / ...) from their
 * pages. Time-boxed (~40s); safe to press repeatedly.
 *
 * POST /api/admin/b2b/harvest-emails
 * → { checked, filled, updates: [{ id, companyName, email }] }
 */
export async function POST() {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const result = await harvestMissingEmails();
    return NextResponse.json(result);
  } catch (e) {
    console.error("POST /api/admin/b2b/harvest-emails", e);
    return NextResponse.json(
      { error: "Could not harvest emails — please try again." },
      { status: 500 }
    );
  }
}
