import { db } from "@/lib/db";
import ZAI from "z-ai-web-dev-sdk";
import { DEFAULT_ENV_MODEL, ensureZaiConfig, isEnvConfigured } from "@/lib/zai-config";
import { compactPKR } from "@/lib/format";
import { categoryLabel } from "@/lib/types";
import type { Lead } from "@/lib/types";

/**
 * AI WhatsApp follow-up agent (Phase 1 — copilot mode).
 *
 * For every lead in the CRM the AI writes ONE personalized WhatsApp message:
 *  - Urdu version + English version (the opener also ASKS the customer which
 *    language they prefer — owner's spec; later replies continue in the
 *    customer's chosen language).
 *  - Real inventory only: the message recommends 1-2 listings matched from
 *    the live database (category + area + budget). The LLM may NOT invent
 *    properties or prices.
 *
 * Sending stays 100% on the owner's own WhatsApp (0309 4499940) via a wa.me
 * click-to-chat link the admin panel opens with the text prefilled — the
 * customer sees a normal message from the owner's number. No unofficial
 * bridge, no ban risk, no WhatsApp Business API needed. A full auto-send
 * bridge can plug into generateFollowUpMessage() later.
 */

export interface MatchedListing {
  reference: string;
  title: string;
  label: string; // compact one-line descriptor for the prompt
  url: string; // canonical listing path (for the panel, not the LLM)
}

const MATCH_LIMIT = 3;

/** Compact per-row descriptor the LLM sees. */
function descriptor(row: {
  reference: string;
  title: string;
  status: string;
  price: number;
  district: string;
  type: string;
  beds: number;
  area: number;
}): string {
  const parts = [
    `${row.reference} — ${row.title}`,
    `${compactPKR(row.price)}${row.status === "RENT" ? "/month" : ""}`,
    row.district,
    categoryLabel(row.type),
    row.beds > 0 ? `${row.beds} bed` : null,
    row.area > 0 ? `${row.area} sqft` : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

/**
 * Pick the best real listings for a lead: the asked-about property first,
 * then exact matches (category + area + budget), progressively relaxing the
 * constraints until we have up to 3 candidates. All published + AVAILABLE.
 */
export async function matchListingsForLead(lead: {
  propertyId?: string | null;
  category?: string | null;
  area?: string | null;
  budget?: number | null;
}): Promise<MatchedListing[]> {
  const select = {
    reference: true,
    title: true,
    status: true,
    price: true,
    district: true,
    type: true,
    beds: true,
    area: true,
    slug: true,
    id: true,
  } as const;

  const picked = new Map<string, (MatchedListing)>();
  const addRows = (
    rows: Array<{
      reference: string;
      title: string;
      status: string;
      price: number;
      district: string;
      type: string;
      beds: number;
      area: number;
      slug: string;
      id: string;
    }>
  ) => {
    for (const r of rows) {
      if (picked.size >= MATCH_LIMIT) break;
      if (picked.has(r.id)) continue;
      picked.set(r.id, {
        reference: r.reference,
        title: r.title,
        label: descriptor(r),
        url: `/property/${r.id}`,
      });
    }
  };

  // 0) The listing the lead was viewing (any state — they saw it themselves).
  if (lead.propertyId) {
    const p = await db.property.findUnique({
      where: { id: lead.propertyId },
      select,
    });
    if (p) addRows([p]);
  }

  const budget = lead.budget && lead.budget > 0 ? lead.budget : null;
  // Buyers tolerate ~15% above their stated budget.
  const budgetWhere = budget ? { price: { lte: Math.round(budget * 1.15) } } : {};

  // 1) Exact: category + area + budget
  if (picked.size < MATCH_LIMIT && lead.category) {
    addRows(
      await db.property.findMany({
        where: {
          published: true,
          listingState: "AVAILABLE",
          type: lead.category,
          ...(lead.area ? { district: lead.area } : {}),
          ...budgetWhere,
        },
        select,
        orderBy: [{ featured: "desc" }, { price: "asc" }],
        take: MATCH_LIMIT,
      })
    );
  }

  // 2) Same category + budget (any area)
  if (picked.size < MATCH_LIMIT && lead.category) {
    addRows(
      await db.property.findMany({
        where: {
          published: true,
          listingState: "AVAILABLE",
          type: lead.category,
          ...budgetWhere,
        },
        select,
        orderBy: [{ featured: "desc" }, { price: "asc" }],
        take: MATCH_LIMIT,
      })
    );
  }

  // 3) Same area, any category (drop budget)
  if (picked.size < MATCH_LIMIT && lead.area) {
    addRows(
      await db.property.findMany({
        where: { published: true, listingState: "AVAILABLE", district: lead.area },
        select,
        orderBy: [{ featured: "desc" }, { createdAt: "desc" }],
        take: MATCH_LIMIT,
      })
    );
  }

  // 4) Featured fallback (always something honest to offer)
  if (picked.size < MATCH_LIMIT) {
    addRows(
      await db.property.findMany({
        where: { published: true, listingState: "AVAILABLE" },
        select,
        orderBy: [{ featured: "desc" }, { createdAt: "desc" }],
        take: MATCH_LIMIT,
      })
    );
  }

  return Array.from(picked.values());
}

/** Status-aware goal for the message (first opener vs follow-up nudge). */
function messageGoal(lead: {
  status: string;
  lastContactedAt?: string | null;
  createdAt: string;
}): string {
  const contacted = lead.lastContactedAt ? new Date(lead.lastContactedAt) : null;
  const daysSince = contacted
    ? Math.max(0, Math.floor((Date.now() - contacted.getTime()) / 86_400_000))
    : null;
  if (!contacted) {
    return "This is the FIRST message (the customer has not been contacted yet): warm opener, confirm their requirement, recommend 1-2 matching options, and ask about the site visit.";
  }
  if (lead.status === "WON") {
    return "The customer already closed a deal: thank them warmly, confirm next steps, ask if friends/family need property help too.";
  }
  if (lead.status === "LOST") {
    return "The customer went cold: one polite check-in, no pressure, leave the door open.";
  }
  return `This is a FOLLOW-UP nudge (last contact ${daysSince ?? "?"} day(s) ago, pipeline stage: ${lead.status}): short, friendly check-in; ask if they are still interested and offer to share new options or arrange a visit.`;
}

function buildPrompt(
  lead: {
    name: string;
    phone: string;
    category?: string | null;
    area?: string | null;
    budget?: number | null;
    message: string;
    source: string;
    status: string;
    lastContactedAt?: string | null;
    createdAt: string;
  },
  matches: MatchedListing[]
): string {
  const wants = [
    lead.category ? `Category: ${categoryLabel(lead.category)}` : null,
    lead.area ? `Area: ${lead.area}` : null,
    lead.budget && lead.budget > 0 ? `Budget: ~${compactPKR(lead.budget)}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return [
    "CUSTOMER:",
    `Name: ${lead.name}`,
    wants || "Category/area/budget: not specified",
    `Their inquiry message: "${lead.message.slice(0, 300)}"`,
    `Came from: ${lead.source}`,
    "",
    messageGoal(lead),
    "",
    "MATCHING PROPERTIES (real inventory — mention at most 2, use these exact prices/codes):",
    matches.length > 0 ? matches.map((m) => `- ${m.label}`).join("\n") : "- (no close match — ask what they are looking for instead, do NOT invent anything)",
  ].join("\n");
}

const SYSTEM_PROMPT = `You are the WhatsApp sales assistant of City Line Property, a real estate agency in Etihad Town Phase 1, Lahore, Pakistan (1% commission, open Mon-Sun 10AM-8PM, office number 0309 4499940, website citylineproperty.com.pk).

Write ONE WhatsApp message to a customer who inquired on the website. STRICT RULES:

1. Output = TWO language versions of the same message: first URDU, then a line with only "----", then ENGLISH. The two versions say the same thing.
2. The URDU version MUST be written in Urdu script (اردو رسم الخط — like "السلام علیکم! آپ کی رہائش کے لیے..."), NEVER Roman Urdu, NEVER English text in the Urdu section.
3. Greet with "Assalam-o-Alaikum {first name}!" (English version) / "السلام علیکم {first name}!" (Urdu version), then one warm line acknowledging their inquiry.
4. Confirm their need in one short line (what + where + budget, if known).
5. Recommend at most 2 options, ONLY from the MATCHING PROPERTIES list — pick the ones closest to the customer's budget and need; ignore ones far away. Use the exact price in words (e.g. "1.25 crore" / "1 کروڑ 25 لاکھ") and the CLP code. NEVER invent properties, prices, plot numbers or availability. If no close match exists, ask what they are looking for instead.
6. Mention they can see photos and a 360° 3D tour of each property on citylineproperty.com.pk.
7. Ask which language they prefer going forward: Urdu version asks "آپ اردو میں بات کریں گے یا English میں؟" and the English version asks "Would you like to continue in Urdu or English?".
8. End with an invitation for a site visit or office visit (Mon-Sun 10AM-8PM).
9. Tone: polite Pakistani business style, no hype, no emoji, no markdown, plain text only.
10. Each language version must be under 90 words. Total under 180 words.
11. Return ONLY the message text — no explanations, no quotes around it, no "Message:" label.`;

export interface FollowUpDraft {
  message: string;
  matches: MatchedListing[];
}

/** Generate the WhatsApp draft for one lead. Throws on LLM failure. */
export async function generateFollowUpMessage(lead: Lead): Promise<FollowUpDraft> {
  const matches = await matchListingsForLead(lead);
  const prompt = buildPrompt(lead, matches);

  await ensureZaiConfig();
  const zai = await ZAI.create();
  const completion = await zai.chat.completions.create({
    messages: [
      { role: "assistant", content: SYSTEM_PROMPT },
      { role: "user", content: prompt },
    ],
    thinking: { type: "disabled" },
    ...(isEnvConfigured() ? { model: process.env.ZAI_MODEL || DEFAULT_ENV_MODEL } : {}),
  });

  let text = completion.choices[0]?.message?.content ?? "";
  text = text
    .trim()
    .replace(/^```[a-z]*\n?/i, "")
    .replace(/\n?```$/i, "")
    .replace(/^(message|draft)\s*:\s*/i, "")
    // The separator must sit on its own line (models sometimes glue it to
    // the Urdu text) — normalise for a clean WhatsApp layout.
    .replace(/\s*-{4,}\s*/g, "\n----\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text) throw new Error("Empty AI response");

  return { message: text, matches };
}
