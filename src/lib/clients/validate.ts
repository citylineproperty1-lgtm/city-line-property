/**
 * Server-side validation for client + requirement payloads (spec §5: validate
 * on save, create once, never trust the client). Shared by the
 * "new client + requirement" and "add requirement to existing client" routes.
 */
import { db } from "@/lib/db";
import { normalizePhone } from "./phone";
import { REQ_STATUSES } from "./types";

export interface ParsedClientInput {
  name: string;
  phone: string;
  phoneDisplay: string;
  altPhone: string | null;
  altPhoneDisplay: string | null;
}

export interface ParsedRequirementInput {
  categoryId: string;
  summary: string;
  description: string;
  societyId: string | null;
  phaseId: string | null;
  blockId: string | null;
  locationText: string;
  sizeMarla: number | null;
  sizeSqft: number | null;
  budgetMin: number | null;
  budgetMax: number | null;
  details: string;
  status: string;
}

export type ParseResult =
  | { ok: true; client: ParsedClientInput; requirement: ParsedRequirementInput }
  | { ok: false; error: string };

function optInt(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function optFloat(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function clean(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export async function parseClientRequirement(
  body: Record<string, unknown>
): Promise<ParseResult> {
  const clientName = clean(body.name, 120);
  if (clientName.length < 2) return { ok: false, error: "Client name is required (min 2 characters)" };

  const phone = normalizePhone(clean(body.phone, 40));
  if (!phone.ok) return { ok: false, error: phone.error || "Invalid phone number" };

  let altPhone: string | null = null;
  let altPhoneDisplay: string | null = null;
  const altRaw = clean(body.altPhone, 40);
  if (altRaw) {
    const alt = normalizePhone(altRaw);
    if (!alt.ok) return { ok: false, error: `Alternate phone: ${alt.error}` };
    altPhone = alt.e164;
    altPhoneDisplay = alt.display;
  }

  const categoryId = clean(body.categoryId, 64);
  if (!categoryId) return { ok: false, error: "Requirement category is required" };
  const category = await db.clientCategory.findFirst({
    where: { id: categoryId, active: true },
    select: { id: true },
  });
  if (!category) return { ok: false, error: "Please choose a valid category" };

  const summary = clean(body.summary, 300);
  if (summary.length < 3) return { ok: false, error: "Requirement summary is required (min 3 characters)" };

  // location hierarchy — derive parent from the deepest selected node so the
  // DB is always consistent (block ⊂ phase ⊂ society)
  let blockId: string | null = clean(body.blockId, 64) || null;
  let phaseId: string | null = clean(body.phaseId, 64) || null;
  let societyId: string | null = clean(body.societyId, 64) || null;

  if (blockId) {
    const block = await db.block.findFirst({ where: { id: blockId, active: true }, select: { phaseId: true } });
    if (!block) return { ok: false, error: "Invalid block" };
    phaseId = block.phaseId;
    const phase = await db.phase.findUnique({ where: { id: phaseId }, select: { societyId: true } });
    if (!phase) return { ok: false, error: "Invalid block phase" };
    societyId = phase.societyId;
  } else if (phaseId) {
    const phase = await db.phase.findFirst({ where: { id: phaseId, active: true }, select: { societyId: true } });
    if (!phase) return { ok: false, error: "Invalid phase" };
    societyId = phase.societyId;
  } else if (societyId) {
    const society = await db.society.findFirst({ where: { id: societyId, active: true }, select: { id: true } });
    if (!society) return { ok: false, error: "Invalid society" };
  }

  const statusRaw = clean(body.status, 20);
  const status = (REQ_STATUSES as string[]).includes(statusRaw) ? statusRaw : "NEW";

  // details must be a flat JSON object of strings/numbers/booleans
  let detailsObj: Record<string, unknown> = {};
  if (body.details && typeof body.details === "object" && !Array.isArray(body.details)) {
    for (const [k, v] of Object.entries(body.details as Record<string, unknown>)) {
      if (typeof v === "string") detailsObj[k] = v.slice(0, 200);
      else if (typeof v === "number" || typeof v === "boolean") detailsObj[k] = v;
    }
  }

  return {
    ok: true,
    client: {
      name: clientName,
      phone: phone.e164,
      phoneDisplay: phone.display,
      altPhone,
      altPhoneDisplay,
    },
    requirement: {
      categoryId,
      summary,
      description: clean(body.description, 4000),
      societyId,
      phaseId,
      blockId,
      locationText: clean(body.locationText, 200),
      sizeMarla: optFloat(body.sizeMarla),
      sizeSqft: optInt(body.sizeSqft),
      budgetMin: optInt(body.budgetMin),
      budgetMax: optInt(body.budgetMax),
      details: JSON.stringify(detailsObj),
      status,
    },
  };
}

/** Parse a dueAt datetime-local / ISO string into a Date or null.
 *  Bare datetime-local values (no timezone, as sent by the UI) are
 *  interpreted as PAKISTAN time (+05:00) — the office works in PKT, so
 *  "3:00 PM picked on the form" must display as 3:00 PM in Karachi, not
 *  drift by the server's UTC offset (spec §11). */
export function parseDueAt(v: unknown): Date | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const t = v.trim();
  const bareLocal = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(t);
  const d = new Date(bareLocal ? `${t}${t.length === 16 ? ":00" : ""}+05:00` : t);
  return Number.isNaN(d.getTime()) ? null : d;
}
