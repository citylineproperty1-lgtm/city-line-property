import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/auth";
import { sendTestEmail } from "@/lib/email";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/settings/email-test — send a small test email through the
 * configured SMTP account (to itself, or { email? }) so the owner can confirm
 * the Gmail App Password works before enabling auto-send.
 */
export async function POST(req: NextRequest) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    let to: string | undefined;
    try {
      const body = (await req.json()) as { email?: string };
      if (body?.email && body.email.trim()) to = body.email.trim();
    } catch {
      // no body — send to the SMTP account itself
    }
    const res = await sendTestEmail(to);
    if (!res.ok) {
      return NextResponse.json({ error: res.error ?? "Test email failed." }, { status: 502 });
    }
    return NextResponse.json({ ok: true, to: to || "(saved email address)" });
  } catch (e) {
    console.error("POST /api/admin/settings/email-test", e);
    return NextResponse.json({ error: "Test email could not be sent." }, { status: 500 });
  }
}
