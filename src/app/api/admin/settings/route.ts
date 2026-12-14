import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { guardAdmin } from "@/lib/auth";
import { setSetting, getSetting } from "@/lib/whatsapp";
import { getEmailSettings, publicEmailSettings } from "@/lib/email";
import { getTelegramSettings, publicTelegramSettings } from "@/lib/telegram";
import { getWaCloudSettings, publicWaCloudSettings } from "@/lib/wa-cloud";
import { AREA_GUIDES } from "@/lib/areas";

export const dynamic = "force-dynamic";

/** Society block map image per area, stored as a Setting (path or data URL). */
const AREA_MAP_KEYS = AREA_GUIDES.map((g) => `area_map_${g.slug}`);

/** Non-secret panel settings (readable by GET, writable by PUT). */
const ALLOWED = [
  "webhook_url",
  "whatsapp_number",
  "whatsapp_number_2",
  "office_address",
  "business_email",
  "office_hours",
  // Email automation (Phase 2) — smtp_pass is write-only, handled separately
  "smtp_host",
  "smtp_port",
  "smtp_user",
  "smtp_from_name",
  "b2b_daily_cap",
  "b2b_auto_enabled",
  // WhatsApp Cloud API (official alert channel) — token handled write-only below
  "wa_phone_number_id",
  "wa_alerts_to",
  "wa_template_name",
  // diagnostic: last auto-send cron outcome (JSON, written by the cron itself)
  "last_b2b_auto_run",
  ...AREA_MAP_KEYS,
];

/** Panel settings (webhook URL, WhatsApp numbers, office info, SMTP). */
export async function GET() {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const rows = await db.setting.findMany({ where: { key: { in: ALLOWED } } });
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const [smtp, telegram, waCloud] = await Promise.all([
      publicEmailSettings(await getEmailSettings()),
      publicTelegramSettings(await getTelegramSettings()),
      publicWaCloudSettings(await getWaCloudSettings()),
    ]);
    return NextResponse.json({ settings: map, smtp, telegram, waCloud });
  } catch (e) {
    console.error("GET /api/admin/settings", e);
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const body = await req.json();
    const updates: [string, string][] = [];
    for (const key of ALLOWED) {
      if (body[key] !== undefined) {
        let value = body[key].toString().trim();
        // CallMeBot's registration reply contains a ready-made link with a
        // literal "text=Your+Text+Here". Swap in our {MESSAGE} placeholder so
        // the GET bridge works without the owner editing the URL by hand.
        if (
          key === "webhook_url" &&
          /api\.callmebot\.com\/whatsapp\.php/i.test(value) &&
          !value.includes("{MESSAGE}")
        ) {
          value = value.replace(/([?&])text=[^&]*/i, "$1text={MESSAGE}");
        }
        updates.push([key, value]);
      }
    }
    // smtp_pass is write-only: store only when a NEW non-empty password is
    // pasted. An empty value means "keep the saved one" (so the owner can
    // save other email fields without re-entering the app password).
    if (typeof body.smtp_pass === "string" && body.smtp_pass.trim() !== "") {
      // Gmail shows app passwords as 4 groups with spaces — strip them.
      updates.push(["smtp_pass", body.smtp_pass.replace(/\s+/g, "")]);
    }
    // telegram_bot_token is write-only like smtp_pass: stored on a non-empty
    // paste, never returned by GET. Empty = keep the saved token.
    if (typeof body.telegram_bot_token === "string" && body.telegram_bot_token.trim() !== "") {
      updates.push(["telegram_bot_token", body.telegram_bot_token.trim()]);
    }
    // wa_cloud_token is write-only (Meta Cloud API access token).
    if (typeof body.wa_cloud_token === "string" && body.wa_cloud_token.trim() !== "") {
      updates.push(["wa_cloud_token", body.wa_cloud_token.trim()]);
    }
    for (const [key, value] of updates) {
      await setSetting(key, value);
    }
    const url = await getSetting("webhook_url");
    return NextResponse.json({ ok: true, saved: updates.length, webhookConfigured: Boolean(url) });
  } catch (e) {
    console.error("PUT /api/admin/settings", e);
    return NextResponse.json({ error: "Could not save settings." }, { status: 500 });
  }
}
