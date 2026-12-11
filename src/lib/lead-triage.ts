import { db } from "@/lib/db";
import ZAI from "z-ai-web-dev-sdk";
import { DEFAULT_ENV_MODEL, ensureZaiConfig, isEnvConfigured } from "@/lib/zai-config";
import { appendLeadActivity } from "@/lib/lead-activity";

/**
 * Phase 3 — AI lead triage.
 *
 * Every new lead gets an automatic first pass (never blocks intake):
 *   - priority  HOT | WARM | COLD
 *   - intent    BUY | SELL | RENT | COMMERCIAL_RENT | INVEST | OTHER
 *   - language  URDU | ENGLISH | UNKNOWN  (guess — the first WhatsApp opener
 *               still explicitly asks the customer, per owner spec)
 *   - summary   one short English sentence for the CRM card
 * plus a default follow-up reminder 2 days after intake (owner's Phase 1
 * rule: "remind me after 2 days if the customer has not replied").
 *
 * Re-runnable from the CRM panel (POST /api/admin/leads/<id>/triage).
 */

export interface TriageResult {
  priority: "HOT" | "WARM" | "COLD";
  intent: "BUY" | "SELL" | "RENT" | "COMMERCIAL_RENT" | "INVEST" | "OTHER";
  language: "URDU" | "ENGLISH" | "UNKNOWN";
  summary: string;
}

const TRIAGE_SYSTEM = `You triage real-estate leads for City Line Property (agency in Etihad Town Phase 1, Lahore, Pakistan). The agency buys/sells plots, houses, apartments, townhouses and rents out homes + commercial floors to IT/sales companies.

For the ONE lead given by the user, output ONLY a JSON object (no prose, no code fences) with exactly these keys:
- "priority": HOT (clear budget + specific requirement + urgency, or asks for a visit / wants to deal soon) | WARM (interested, some detail, no urgency) | COLD (vague, browsing, price-only question)
- "intent": BUY | SELL | RENT (wants to rent a home) | COMMERCIAL_RENT (company wants office/floor space) | INVEST | OTHER
- "language": URDU if the message is in Urdu script OR Roman Urdu (e.g. "mujhe plot chahiye"), ENGLISH if clearly English, UNKNOWN if it is too short to tell
- "summary": ONE short English sentence (max 18 words) that a busy agent can read at a glance — what they want, where, budget if given. Never invent facts not in the lead.

Rules: judge only from the given data. Unknown fields are simply absent from the summary.`;

function stripFences(text: string): string {
  return text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function parseTriage(raw: string): TriageResult | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFences(raw));
  } catch {
    const m = stripFences(raw).match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      parsed = JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object") return null;
  const o = parsed as Record<string, unknown>;
  const priority = String(o.priority ?? "").toUpperCase();
  const intent = String(o.intent ?? "").toUpperCase();
  const language = String(o.language ?? "").toUpperCase();
  const summary = String(o.summary ?? "").trim().slice(0, 200);
  return {
    priority: ["HOT", "WARM", "COLD"].includes(priority)
      ? (priority as TriageResult["priority"])
      : "WARM",
    intent: ["BUY", "SELL", "RENT", "COMMERCIAL_RENT", "INVEST", "OTHER"].includes(intent)
      ? (intent as TriageResult["intent"])
      : "OTHER",
    language: ["URDU", "ENGLISH", "UNKNOWN"].includes(language)
      ? (language as TriageResult["language"])
      : "UNKNOWN",
    summary,
  };
}

/** Analyse one lead and persist the AI triage + default follow-up. Safe to call repeatedly. */
export async function triageLead(leadId: string): Promise<TriageResult | null> {
  const lead = await db.lead.findUnique({ where: { id: leadId } });
  if (!lead) return null;

  await ensureZaiConfig();
  const zai = await ZAI.create();
  const completion = await zai.chat.completions.create({
    messages: [
      { role: "assistant", content: TRIAGE_SYSTEM },
      {
        role: "user",
        content: [
          `Name: ${lead.name}`,
          lead.category ? `Interested category: ${lead.category.replace(/-/g, " ")}` : null,
          lead.area ? `Area: ${lead.area}` : null,
          lead.budget ? `Budget: PKR ${lead.budget.toLocaleString("en-PK")}` : null,
          lead.source ? `Source: ${lead.source}` : null,
          `Message: "${lead.message.slice(0, 500)}"`,
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ],
    thinking: { type: "disabled" },
    ...(isEnvConfigured() ? { model: process.env.ZAI_MODEL || DEFAULT_ENV_MODEL } : {}),
  });

  const result = parseTriage(completion.choices[0]?.message?.content ?? "");
  if (!result) return null;

  const data: Record<string, unknown> = {
    aiSummary: result.summary,
    aiPriority: result.priority,
    aiIntent: result.intent,
    aiLanguage: result.language,
    aiAnalyzedAt: new Date(),
  };

  // Owner's rule: an untouched NEW lead reminds us after 2 days. Only set the
  // default when no reminder exists yet (admin-set reminders win).
  if (lead.status === "NEW" && !lead.followUpAt && !lead.lastContactedAt) {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    d.setHours(10, 0, 0, 0); // office opens 10AM PKT-ish
    data.followUpAt = d;
  }

  await db.lead.update({ where: { id: leadId }, data });
  await appendLeadActivity(leadId, {
    type: "ai",
    detail: `AI triage: ${result.priority} · ${result.intent.replace(/_/g, " ").toLowerCase()} · ${result.language.toLowerCase()} — ${result.summary}`,
  });

  return result;
}
