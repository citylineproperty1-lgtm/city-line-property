import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/whatsapp";
import { generatePitchEmail, findProspects } from "@/lib/b2b";
import { appendProspectActivity } from "@/lib/prospect-activity";
import { getEmailSettings, sendEmail, splitSubjectBody } from "@/lib/email";
import { pushOwnerMessage } from "@/lib/daily-report";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Daily B2B auto-outreach cron — wired in vercel.json every day 10:00
 * Pakistan time (05:00 UTC). Only runs when BOTH are true:
 *   • Settings → b2b_auto_enabled = "on" (owner's explicit opt-in switch)
 *   • SMTP configured (Settings → Email automation)
 * Sends up to b2b_daily_cap minus emails already sent today, oldest NEW
 * prospects first (those with an email address). Skips prospects without an
 * email — they stay NEW for the owner to chase. A short WhatsApp summary is
 * pushed through the same webhook bridge as the morning report.
 *
 * Auth: CRON_SECRET enforced when the env var is set (same as daily-report).
 */

const PKT_MS = 5 * 60 * 60 * 1000;

function pktDayStart(now = Date.now()): Date {
  const d = new Date(now + PKT_MS);
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() - PKT_MS);
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization") ?? "";
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  /** Persist the outcome so the panel can show "last run" to the owner. */
  const recordRun = async (run: {
    sent?: number;
    failed?: number;
    cap?: number;
    capRemaining?: number;
    found?: number;
    skippedReason?: string;
    error?: string;
  }) => {
    try {
      await setSetting("last_b2b_auto_run", JSON.stringify({ at: new Date().toISOString(), ...run }));
    } catch (e) {
      console.error("could not persist last_b2b_auto_run", e);
    }
  };

  try {
    const [auto, capSetting, smtp] = await Promise.all([
      getSetting("b2b_auto_enabled"),
      getSetting("b2b_daily_cap"),
      getEmailSettings(),
    ]);

    if (auto !== "on") {
      await recordRun({ skippedReason: "auto-send is off (Settings)" });
      return NextResponse.json({ ok: true, skipped: true, reason: "auto-send is off (Settings)" });
    }
    if (!smtp.configured) {
      await recordRun({ skippedReason: "SMTP not configured (Settings)" });
      return NextResponse.json({ ok: true, skipped: true, reason: "SMTP not configured (Settings)" });
    }

    const cap = Math.max(1, Math.min(200, Number(capSetting) || 25));
    const sentToday = await db.b2BProspect.count({
      where: { lastEmailedAt: { gte: pktDayStart() } },
    });
    const remaining = Math.max(0, cap - sentToday);
    if (remaining === 0) {
      await recordRun({ cap, capRemaining: 0, skippedReason: `daily cap ${cap} already used` });
      return NextResponse.json({ ok: true, skipped: true, reason: `daily cap ${cap} already used` });
    }

    // AUTO-GROW the pipeline: one small finder round (all business types,
    // tight budget) so fresh companies + emails keep flowing in every day,
    // and today's batch can include them. Best-effort — never blocks sending.
    let autoFound = 0;
    try {
      const fr = await findProspects("all", undefined, { budgetMs: 15_000, maxHarvestSites: 4 });
      autoFound = fr.added;
    } catch (e) {
      console.error("b2b auto-fill round failed", e);
    }

    const targets = await db.b2BProspect.findMany({
      where: { status: "NEW", email: { not: "" } },
      orderBy: { createdAt: "asc" },
      take: remaining,
    });

    if (targets.length === 0) {
      await recordRun({ cap, capRemaining: remaining, skippedReason: "no NEW companies with an email left" });
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "no NEW companies with an email left",
      });
    }

    let sent = 0;
    let failed = 0;
    const sentNames: string[] = [];

    for (const p of targets) {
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
        const res = await sendEmail(p.email, subject, bodyText, {
          host: smtp.host,
          port: smtp.port,
          user: smtp.user,
          pass: smtp.pass,
          fromName: smtp.fromName,
        });
        if (res.ok) {
          sent++;
          sentNames.push(p.companyName);
          await db.b2BProspect.update({
            where: { id: p.id },
            data: { status: "EMAILED", lastEmailedAt: new Date() },
          });
          await appendProspectActivity(p.id, { type: "email", detail: `Intro email sent to ${p.email}` });
        } else {
          failed++;
          await appendProspectActivity(p.id, { type: "email", detail: `Auto-send failed: ${res.error ?? "unknown"}` });
        }
      } catch (err) {
        failed++;
        console.error("b2b outreach prospect failed", p.companyName, err);
      }
    }

    // WhatsApp summary to the owner (SKIPPED silently when no webhook_url).
    if (sent > 0) {
      const lines = [
        "🤝 *B2B outreach — City Line Property*",
        "",
        `✉️ Intro emails sent today: ${sent}`,
        ...sentNames.slice(0, 5).map((n) => `  • ${n}`),
        sentNames.length > 5 ? `  • … and ${sentNames.length - 5} more` : "",
        autoFound > 0 ? `\n🆕 New companies found this morning: ${autoFound}` : "",
        "",
        `Pipeline: ${await db.b2BProspect.count({ where: { status: "NEW" } })} companies still new.`,
        "Check replies in the admin panel → B2B tab.",
      ].filter(Boolean);
      await pushOwnerMessage(lines.join("\n"), "b2b_outreach");
    }

    await recordRun({
      sent,
      failed,
      cap,
      capRemaining: Math.max(0, remaining - sent),
      found: autoFound,
    });

    return NextResponse.json({
      ok: true,
      sent,
      failed,
      cap,
      capRemaining: Math.max(0, remaining - sent),
      found: autoFound,
    });
  } catch (e) {
    console.error("GET /api/cron/b2b-outreach", e);
    return NextResponse.json({ error: "B2B outreach cron failed." }, { status: 500 });
  }
}
