import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/auth";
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
 * Daily CRM report (Phase 3).
 *  GET  → live report for today (real numbers + AI focus lines).
 *  POST → push today's report to the owner's WhatsApp through the
 *         configured webhook bridge (CallMeBot / n8n / Make.com).
 */
export async function GET() {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const [report, last] = await Promise.all([buildDailyReport(), lastReportSnapshot()]);
    return NextResponse.json({ report, last });
  } catch (e) {
    console.error("GET /api/admin/reports/daily", e);
    return NextResponse.json({ error: "Failed to build the daily report." }, { status: 500 });
  }
}

export async function POST() {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const report = await buildDailyReport();
    const status = await pushOwnerMessage(report.briefing, "daily_report");
    await saveReportSnapshot(report, status);
    return NextResponse.json({
      ok: status === "SENT",
      status,
      ...(status === "SKIPPED"
        ? {
            hint: "No alert channel connected yet — in Settings connect the WhatsApp webhook or Telegram, or just copy the report.",
          }
        : {}),
    });
  } catch (e) {
    console.error("POST /api/admin/reports/daily", e);
    return NextResponse.json({ error: "Could not send the daily report." }, { status: 500 });
  }
}
