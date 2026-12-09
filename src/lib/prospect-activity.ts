import { db } from "@/lib/db";

/**
 * B2BProspect activity log — append-only JSON column (`activities`),
 * same pattern as the Lead CRM timeline (src/lib/lead-activity.ts).
 * Entries: { at, type: "found"|"pitch"|"email"|"status"|"note", detail }
 */

export interface ProspectActivity {
  at: string;
  type: string;
  detail: string;
}

export async function appendProspectActivity(
  prospectId: string,
  entry: { type: string; detail: string }
): Promise<ProspectActivity[]> {
  try {
    const row = await db.b2BProspect.findUnique({
      where: { id: prospectId },
      select: { activities: true },
    });
    let list: ProspectActivity[] = [];
    try {
      list = row ? (JSON.parse(row.activities || "[]") as ProspectActivity[]) : [];
    } catch {
      list = [];
    }
    list.push({ at: new Date().toISOString(), type: entry.type, detail: entry.detail });
    const trimmed = list.slice(-50);
    await db.b2BProspect.update({
      where: { id: prospectId },
      data: { activities: JSON.stringify(trimmed) },
    });
    return trimmed;
  } catch (e) {
    // Activity logging must never break the main operation.
    console.error("appendProspectActivity", e);
    return [];
  }
}

export function parseProspectActivities(
  raw: string | null | undefined,
  limit = 30
): ProspectActivity[] {
  try {
    const list = raw ? (JSON.parse(raw) as ProspectActivity[]) : [];
    return Array.isArray(list) ? list.slice(-limit) : [];
  } catch {
    return [];
  }
}
