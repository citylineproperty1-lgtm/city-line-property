import { db } from "@/lib/db";
import ZAI from "z-ai-web-dev-sdk";
import { DEFAULT_ENV_MODEL, ensureZaiConfig, isEnvConfigured } from "@/lib/zai-config";
import { getSetting } from "@/lib/whatsapp";

/**
 * Phase 3 — daily CRM report for the owner.
 *
 * Builds a WhatsApp-style briefing (real data only: new leads, hot pipeline,
 * follow-ups due, site visits, B2B finder progress) + 2-4 AI "focus today"
 * lines. Delivered two ways:
 *   1. Admin panel Overview tab → live card with Copy / "Send to my WhatsApp".
 *   2. Vercel cron → GET /api/cron/daily-report pushes it automatically every
 *      morning through the same webhook bridge as lead notifications
 *      (CallMeBot {MESSAGE} template or any POST JSON gateway).
 */

export interface DailyStats {
  newLeads: number;
  hotOpen: number;
  followUpsToday: number;
  followUpsOverdue: number;
  visitsToday: number;
  b2b: { total: number; newToday: number; emailed: number; replied: number; interested: number; meeting: number };
}

export interface NewLeadRow {
  name: string;
  priority: string | null;
  intent: string | null;
  area: string | null;
  budget: number | null;
  message: string;
  status: string;
}

export interface DailyReport {
  date: string; // PKT date, YYYY-MM-DD
  dateLabel: string;
  stats: DailyStats;
  newLeadRows: NewLeadRow[];
  advice: string; // AI focus-today lines ("" when AI unavailable)
  briefing: string; // full plain-text report (WhatsApp ready)
}

/** Pakistan Standard Time is UTC+5, no DST. */
const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

function pktDayStart(now = Date.now()): Date {
  const d = new Date(now + PKT_OFFSET_MS);
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() - PKT_OFFSET_MS);
}

function pktDayEnd(now = Date.now()): Date {
  const s = pktDayStart(now);
  return new Date(s.getTime() + 24 * 60 * 60 * 1000 - 1);
}

function compactBudget(budget: number | null): string {
  if (!budget || budget <= 0) return "";
  if (budget >= 10_000_000) return `${(budget / 10_000_000).toFixed(2).replace(/\.00$/, "")} crore`;
  return `${Math.round(budget / 100_000)} lac`;
}

/** Compose the deterministic briefing text (no AI needed for the numbers). */
function buildBriefing(
  dateLabel: string,
  stats: DailyStats,
  rows: NewLeadRow[],
  advice: string
): string {
  const L: string[] = [];
  L.push(`*Daily Report — City Line Property*`);
  L.push(`${dateLabel}`);
  L.push("");
  L.push(`📥 New leads today: ${stats.newLeads}`);
  if (rows.length > 0) {
    for (const r of rows.slice(0, 6)) {
      const bits = [
        r.priority ?? null,
        r.intent ? r.intent.replace(/_/g, " ").toLowerCase() : null,
        r.area ?? null,
        r.budget ? compactBudget(r.budget) : null,
      ].filter(Boolean) as string[];
      L.push(`  • ${r.name}${bits.length ? ` — ${bits.join(" · ")}` : ""}`);
    }
    if (rows.length > 6) L.push(`  • … and ${rows.length - 6} more (see the panel)`);
  }
  L.push("");
  L.push(`🔥 Hot leads open: ${stats.hotOpen}`);
  L.push(`⏰ Follow-ups due today: ${stats.followUpsToday}${stats.followUpsOverdue ? ` (⚠️ ${stats.followUpsOverdue} overdue)` : ""}`);
  L.push(`🏢 Site visits planned today: ${stats.visitsToday}`);
  L.push(
    `🤝 B2B finder: ${stats.b2b.total} companies (${stats.b2b.newToday} new today) · ${stats.b2b.emailed} emailed · ${stats.b2b.replied} replied · ${stats.b2b.interested} interested · ${stats.b2b.meeting} meeting`
  );
  if (advice) {
    L.push("");
    L.push("🎯 Focus today:");
    for (const line of advice.split("\n").filter(Boolean).slice(0, 4)) {
      L.push(`  ${line.trim()}`);
    }
  }
  return L.join("\n");
}

async function buildAdvice(
  stats: DailyStats,
  rows: NewLeadRow[],
  overdueSample: string[]
): Promise<string> {
  try {
    await ensureZaiConfig();
    const zai = await ZAI.create();
    const completion = await zai.chat.completions.create({
      messages: [
        {
          role: "assistant",
          content: `You are the morning planner of a small Lahore real-estate agency (City Line Property, 1% commission, open Mon-Sun 10AM-8PM, phone 0309 4499940). You get the day's numbers and must output 2-4 SHORT lines (one per line, max 14 words each, no bullets, no markdown, plain text only) telling the owner what to focus on TODAY.

Rules:
- Use ONLY the given numbers and names. Never invent leads, visits or companies.
- Priorities: overdue follow-ups first, then hot leads, then today's visits, then B2B replies.
- If everything is zero, say one calm line: today is a good day to add inventory or follow up old leads.
- Language: simple English a busy owner reads in 5 seconds.`,
        },
        {
          role: "user",
          content: [
            `New leads today: ${stats.newLeads}`,
            `Open HOT leads: ${stats.hotOpen}`,
            `Follow-ups due today: ${stats.followUpsToday}`,
            `Follow-ups overdue: ${stats.followUpsOverdue}`,
            overdueSample.length ? `Overdue lead names: ${overdueSample.slice(0, 4).join(", ")}` : null,
            `Site visits planned today: ${stats.visitsToday}`,
            `B2B companies: ${stats.b2b.total} total, ${stats.b2b.emailed} emailed, ${stats.b2b.replied} replied, ${stats.b2b.interested} interested, ${stats.b2b.meeting} meeting`,
            rows.length
              ? `Today's new leads:\n${rows
                  .slice(0, 6)
                  .map(
                    (r) =>
                      `- ${r.name}${r.priority ? ` (${r.priority})` : ""}: ${r.message.slice(0, 80)}`
                  )
                  .join("\n")}`
              : null,
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ],
      thinking: { type: "disabled" },
      ...(isEnvConfigured() ? { model: process.env.ZAI_MODEL || DEFAULT_ENV_MODEL } : {}),
    });
    const text = (completion.choices[0]?.message?.content ?? "")
      .trim()
      .replace(/^```[a-z]*\n?/i, "")
      .replace(/\n?```$/i, "")
      .replace(/^[-•*\d.\s]+/gm, "")
      .trim();
    return text.slice(0, 600);
  } catch (e) {
    console.error("daily report advice failed", e);
    return "";
  }
}

/** Aggregate the day's real numbers + briefing + AI advice. */
export async function buildDailyReport(): Promise<DailyReport> {
  const now = new Date();
  const dayStart = pktDayStart(now.getTime());
  const dayEnd = pktDayEnd(now.getTime());

  const [todayLeads, openLeads, visitRows, b2bRows] = await Promise.all([
    db.lead.findMany({
      where: { createdAt: { gte: dayStart } },
      orderBy: { createdAt: "desc" },
      select: {
        name: true,
        message: true,
        status: true,
        area: true,
        budget: true,
        aiPriority: true,
        aiIntent: true,
      },
    }),
    db.lead.findMany({
      where: { status: { notIn: ["WON", "LOST"] } },
      select: { aiPriority: true, followUpAt: true, name: true, status: true },
    }),
    db.siteVisit.findMany({
      where: { scheduledAt: { gte: dayStart, lte: dayEnd } },
      select: { id: true, status: true },
    }),
    db.b2BProspect.findMany({
      select: { id: true, status: true, createdAt: true },
    }),
  ]);

  const overdueRows = openLeads.filter(
    (r) => r.followUpAt && r.followUpAt.getTime() < now.getTime()
  );
  const dueTodayRows = openLeads.filter(
    (r) =>
      r.followUpAt &&
      r.followUpAt.getTime() >= now.getTime() &&
      r.followUpAt.getTime() <= dayEnd.getTime()
  );

  const stats: DailyStats = {
    newLeads: todayLeads.length,
    hotOpen: openLeads.filter((r) => r.aiPriority === "HOT").length,
    followUpsToday: dueTodayRows.length,
    followUpsOverdue: overdueRows.length,
    visitsToday: visitRows.filter((v) => v.status === "PLANNED").length,
    b2b: {
      total: b2bRows.length,
      newToday: b2bRows.filter((r) => r.createdAt >= dayStart).length,
      emailed: b2bRows.filter((r) => ["EMAILED", "REPLIED", "INTERESTED", "MEETING"].includes(r.status)).length,
      replied: b2bRows.filter((r) => ["REPLIED", "INTERESTED", "MEETING"].includes(r.status)).length,
      interested: b2bRows.filter((r) => ["INTERESTED", "MEETING"].includes(r.status)).length,
      meeting: b2bRows.filter((r) => r.status === "MEETING").length,
    },
  };

  const newLeadRows: NewLeadRow[] = todayLeads.map((r) => ({
    name: r.name,
    priority: r.aiPriority,
    intent: r.aiIntent,
    area: r.area,
    budget: r.budget,
    message: r.message,
    status: r.status,
  }));

  const advice = await buildAdvice(
    stats,
    newLeadRows,
    overdueRows.map((r) => r.name)
  );

  const dateLabel = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Karachi",
  }).format(now);

  const briefing = buildBriefing(dateLabel, stats, newLeadRows, advice);

  return {
    date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(now), // YYYY-MM-DD
    dateLabel,
    stats,
    newLeadRows,
    advice,
    briefing,
  };
}

export type PushStatus = "SENT" | "FAILED" | "SKIPPED";

/** Push any plain-text message to the owner through the configured webhook bridge. */
export async function pushOwnerMessage(
  message: string,
  type = "daily_report"
): Promise<PushStatus> {
  const url = await getSetting("webhook_url");
  if (!url) return "SKIPPED";
  try {
    let ok = false;
    let note = "";
    if (url.includes("{MESSAGE}")) {
      const target = url.replaceAll("{MESSAGE}", encodeURIComponent(message));
      const res = await fetch(target, { method: "GET", signal: AbortSignal.timeout(10_000) });
      ok = res.ok;
      note = `HTTP ${res.status}`;
    } else {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, timestamp: new Date().toISOString(), message }),
        signal: AbortSignal.timeout(10_000),
      });
      ok = res.ok;
      note = `HTTP ${res.status}`;
    }
    if (!ok) console.error("pushOwnerMessage webhook responded", note);
    return ok ? "SENT" : "FAILED";
  } catch (err) {
    console.error("pushOwnerMessage failed", err);
    return "FAILED";
  }
}

/** Persist the latest report snapshot so the panel can show what was sent. */
export async function saveReportSnapshot(
  report: DailyReport,
  pushStatus: PushStatus
): Promise<void> {
  const value = JSON.stringify({
    date: report.date,
    dateLabel: report.dateLabel,
    briefing: report.briefing,
    pushStatus,
    pushedAt: new Date().toISOString(),
  });
  await db.setting.upsert({
    where: { key: "last_daily_report" },
    update: { value },
    create: { key: "last_daily_report", value },
  });
}

export async function lastReportSnapshot(): Promise<{
  date: string;
  dateLabel: string;
  briefing: string;
  pushStatus: string;
  pushedAt: string;
} | null> {
  const raw = await getSetting("last_daily_report");
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (typeof o.date !== "string") return null;
    return {
      date: o.date,
      dateLabel: String(o.dateLabel ?? o.date),
      briefing: String(o.briefing ?? ""),
      pushStatus: String(o.pushStatus ?? "SKIPPED"),
      pushedAt: String(o.pushedAt ?? ""),
    };
  } catch {
    return null;
  }
}
