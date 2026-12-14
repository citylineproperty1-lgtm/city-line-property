import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { guardAdmin } from "@/lib/auth";
import { getSetting } from "@/lib/whatsapp";
import { parseProspectActivities } from "@/lib/prospect-activity";

export const dynamic = "force-dynamic";

export const PROSPECT_STATUSES = [
  "NEW",
  "EMAILED",
  "REPLIED",
  "INTERESTED",
  "MEETING",
  "NOT_INTERESTED",
  "CLOSED",
] as const;

/** B2B prospects inbox — the floor-leasing pipeline. */
export async function GET(req: NextRequest) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim() ?? "";
    const status = sp.get("status") ?? "";

    const where: Record<string, unknown> = {};
    if (q) {
      where.OR = [
        { companyName: { contains: q, mode: "insensitive" as const } },
        { industry: { contains: q, mode: "insensitive" as const } },
        { email: { contains: q, mode: "insensitive" as const } },
        { address: { contains: q, mode: "insensitive" as const } },
      ];
    }
    if ((PROSPECT_STATUSES as readonly string[]).includes(status)) {
      where.status = status;
    }

    const rows = await db.b2BProspect.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      take: 300,
    });

    // Auto-send state for the header chip (enabled + last cron outcome).
    const [autoEnabled, lastRunRaw] = await Promise.all([
      getSetting("b2b_auto_enabled"),
      getSetting("last_b2b_auto_run"),
    ]);
    let lastRun: { at?: string; sent?: number; failed?: number; skippedReason?: string } | null = null;
    if (lastRunRaw) {
      try {
        lastRun = JSON.parse(lastRunRaw) as typeof lastRun;
      } catch {
        lastRun = null;
      }
    }

    return NextResponse.json({
      auto: { enabled: autoEnabled === "on", lastRun },
      prospects: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        pitchAt: r.pitchAt ? r.pitchAt.toISOString() : null,
        lastEmailedAt: r.lastEmailedAt ? r.lastEmailedAt.toISOString() : null,
        activities: parseProspectActivities(r.activities),
      })),
    });
  } catch (e) {
    console.error("GET /api/admin/b2b/prospects", e);
    return NextResponse.json({ error: "Failed to load prospects" }, { status: 500 });
  }
}
