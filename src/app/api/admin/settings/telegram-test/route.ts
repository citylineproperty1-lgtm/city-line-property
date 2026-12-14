import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/auth";
import { sendTelegram } from "@/lib/telegram";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/settings/telegram-test — send a short test message to the
 * linked chat so the owner can confirm the bot works before relying on the
 * daily report / lead alerts.
 */
const SAMPLE =
  "✅ Test message from City Line Property admin — Telegram alerts are working.";

export async function POST(req: NextRequest) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const res = await sendTelegram(SAMPLE);
    if (!res.ok) {
      return NextResponse.json({ error: res.error ?? "Test message failed." }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("POST /api/admin/settings/telegram-test", e);
    return NextResponse.json({ error: "Test message could not be sent." }, { status: 500 });
  }
}
