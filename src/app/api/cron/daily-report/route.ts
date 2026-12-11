import { NextRequest, NextResponse } from "next/server";
import {
  buildDailyReport,
  lastReportSnapshot,
  pushOwnerMessage,
  saveReportSnapshot,
} from "@/lib/daily-report";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Morning cron — pushes the daily CRM report to the owner's WhatsApp.
 * Wired in vercel.json: every day 07:00 Pakistan time (02:00 UTC).
 *
 * Auth: when the CRON_SECRET env var is set on Vercel, the platform attaches
 * `Authorization: Bearer <CRON_SECRET>` and we enforce it. Without the env
 * var the endpoint stays open but is idempotent (only one push per PKT day)
 * and only ever writes the report snapshot — nothing sensitive is exposed.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization") ?? "";
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const report = await buildDailyReport();
    const last = await lastReportSnapshot();

    // Idempotent: one report per Pakistan day.
    if (last && last.date === report.date && last.pushStatus === "SENT") {
      return NextResponse.json({ ok: true, skipped: true, reason: "already sent today" });
    }

    const status = await pushOwnerMessage(report.briefing, "daily_report");
    await saveReportSnapshot(report, status);
    return NextResponse.json({
      ok: true,
      date: report.date,
      pushStatus: status,
      ...(status === "SKIPPED"
        ? { reason: "no webhook_url configured (Settings) — report saved in the panel" }
        : {}),
    });
  } catch (e) {
    console.error("GET /api/cron/daily-report", e);
    return NextResponse.json({ error: "Daily report cron failed." }, { status: 500 });
  }
}
