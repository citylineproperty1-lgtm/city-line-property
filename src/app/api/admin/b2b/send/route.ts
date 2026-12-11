import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { guardAdmin } from "@/lib/auth";
import { generatePitchEmail } from "@/lib/b2b";
import { appendProspectActivity } from "@/lib/prospect-activity";
import { sendEmail, splitSubjectBody } from "@/lib/email";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/b2b/send — SMTP-send the AI pitch email(s).
 * Body: { ids?: string[] } (specific prospects) or { limit?: number }
 * (oldest-first NEW prospects with an email). Each send:
 *   • drafts the pitch with AI when missing
 *   • sends via the Settings → Email automation SMTP account
 *   • marks NEW → EMAILED, stamps lastEmailedAt, logs activity
 * A daily cap (b2b_daily_cap, default 25) protects the sender account.
 */

const PKT_MS = 5 * 60 * 60 * 1000;

function pktDayStart(now = Date.now()): Date {
  const d = new Date(now + PKT_MS);
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() - PKT_MS);
}

const MAX_BATCH = 15;

export async function POST(req: NextRequest) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const body = (await req.json().catch(() => ({}))) as { ids?: string[]; limit?: number };

    const capSetting = await db.setting.findUnique({ where: { key: "b2b_daily_cap" } });
    const cap = Math.max(1, Math.min(200, Number(capSetting?.value) || 25));

    const sentToday = await db.b2BProspect.count({
      where: { lastEmailedAt: { gte: pktDayStart() } },
    });
    let remaining = Math.max(0, cap - sentToday);
    if (remaining === 0) {
      return NextResponse.json({
        results: [],
        sent: 0,
        failed: 0,
        skipped: 0,
        capRemaining: 0,
        note: `Daily limit reached (${cap} emails today) — the cap resets at midnight Pakistan time.`,
      });
    }

    // Pick targets
    const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === "string") : [];
    const prospects = ids.length
      ? await db.b2BProspect.findMany({ where: { id: { in: ids } }, orderBy: { createdAt: "asc" } })
      : await db.b2BProspect.findMany({
          where: { status: "NEW", email: { not: "" } },
          orderBy: { createdAt: "asc" },
          take: Math.min(Math.max(1, Number(body.limit) || 5), MAX_BATCH, remaining),
        });

    const results: Array<{ id: string; companyName: string; ok: boolean; error?: string; skipped?: boolean }> = [];
    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (const p of prospects.slice(0, remaining)) {
      if (!p.email) {
        skipped++;
        results.push({ id: p.id, companyName: p.companyName, ok: false, skipped: true, error: "no email on file" });
        continue;
      }
      try {
        let subject: string;
        let bodyText: string;
        if (p.pitchDraft) {
          ({ subject, body: bodyText } = splitSubjectBody(p.pitchDraft));
        } else {
          const draft = await generatePitchEmail({
            id: p.id,
            companyName: p.companyName,
            industry: p.industry,
            website: p.website,
            size: p.size,
            address: p.address,
          });
          subject = draft.subject;
          bodyText = draft.body;
        }
        const res = await sendEmail(p.email, subject, bodyText);
        if (res.ok) {
          sent++;
          await db.b2BProspect.update({
            where: { id: p.id },
            data: {
              status: p.status === "NEW" ? "EMAILED" : p.status,
              lastEmailedAt: new Date(),
            },
          });
          await appendProspectActivity(p.id, { type: "email", detail: `Intro email sent to ${p.email}` });
          results.push({ id: p.id, companyName: p.companyName, ok: true });
        } else {
          failed++;
          await appendProspectActivity(p.id, { type: "email", detail: `Send failed: ${res.error ?? "unknown"}` });
          results.push({ id: p.id, companyName: p.companyName, ok: false, error: res.error });
        }
      } catch (err) {
        failed++;
        const msg = err instanceof Error ? err.message.slice(0, 200) : "unknown error";
        await appendProspectActivity(p.id, { type: "email", detail: `Send failed: ${msg}` });
        results.push({ id: p.id, companyName: p.companyName, ok: false, error: msg });
      }
    }

    const skippedNoSlot = Math.max(0, prospects.length - remaining);
    return NextResponse.json({
      results,
      sent,
      failed,
      skipped: skipped + skippedNoSlot,
      capRemaining: Math.max(0, remaining - sent),
    });
  } catch (e) {
    console.error("POST /api/admin/b2b/send", e);
    return NextResponse.json({ error: "B2B email send failed." }, { status: 500 });
  }
}
