import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/auth";
import { getSetting } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/settings/webhook-test — fire one test message through the
 * webhook bridge (CallMeBot-style {MESSAGE} GET template, or any JSON POST
 * gateway). Body { url? } tests an unsaved URL; without a body the saved one
 * is used. (Named "webhook-test" — bare "test" paths are gitignored.)
 */

const SAMPLE = "✅ Test message from City Line Property admin — WhatsApp alerts are working.";

export async function POST(req: NextRequest) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    let url = await getSetting("webhook_url");
    try {
      const body = (await req.json()) as { url?: string };
      if (body?.url && body.url.trim()) url = body.url.trim();
    } catch {
      // no body — use the saved URL
    }
    if (!url) {
      return NextResponse.json({ error: "No webhook URL configured." }, { status: 400 });
    }

    let ok = false;
    let status = "";
    if (url.includes("{MESSAGE}")) {
      const target = url.replaceAll("{MESSAGE}", encodeURIComponent(SAMPLE));
      const res = await fetch(target, { method: "GET", signal: AbortSignal.timeout(10_000) });
      ok = res.ok;
      status = `HTTP ${res.status}`;
    } else {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "test", timestamp: new Date().toISOString(), message: SAMPLE }),
        signal: AbortSignal.timeout(10_000),
      });
      ok = res.ok;
      status = `HTTP ${res.status}`;
    }
    if (!ok) {
      return NextResponse.json(
        { error: `Webhook responded with ${status} — check the URL.` },
        { status: 502 }
      );
    }
    return NextResponse.json({ ok: true, status });
  } catch (e) {
    console.error("POST /api/admin/settings/webhook-test", e);
    return NextResponse.json({ error: "Test message could not be delivered." }, { status: 500 });
  }
}
