import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/auth";
import { sendWaCloud } from "@/lib/wa-cloud";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/settings/wa-cloud-test — send a short test message through
 * the Meta WhatsApp Cloud API to the owner's alert number, so he can confirm
 * Phone number ID + token + recipient are correct before relying on the
 * daily report / lead alerts.
 */
const SAMPLE =
  "✅ Test message from City Line Property admin — WhatsApp Cloud API alerts are working.";

export async function POST(req: NextRequest) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const res = await sendWaCloud(SAMPLE);
    if (!res.ok) {
      return NextResponse.json({ error: res.error ?? "Test message failed." }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("POST /api/admin/settings/wa-cloud-test", e);
    return NextResponse.json({ error: "Test message could not be sent." }, { status: 500 });
  }
}
