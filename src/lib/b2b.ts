import { db } from "@/lib/db";
import ZAI from "z-ai-web-dev-sdk";
import { DEFAULT_ENV_MODEL, ensureZaiConfig, isEnvConfigured } from "@/lib/zai-config";
import { BUSINESS } from "@/lib/business";
import { appendProspectActivity } from "@/lib/prospect-activity";

/**
 * Phase 2 — B2B finder (floor leasing to IT / software / sales companies).
 *
 * Pipeline: web search (z-ai SDK `web_search` function) → LLM structuring
 * (results → clean company cards, job boards/directories/news excluded) →
 * de-duplicated persistence in the B2BProspect table → per-prospect AI pitch
 * email the admin sends via mailto / copy.
 *
 * Everything runs through the same ZAI bootstrap as the lead follow-up agent,
 * so it works in the sandbox (config file) and on Vercel (ZAI_* env vars).
 */

export interface FoundProspect {
  companyName: string;
  industry: string;
  website: string;
  email: string;
  phone: string;
  address: string;
  size: string;
  sourceUrl: string;
}

export interface FindResult {
  found: number; // raw companies the AI extracted
  added: number; // new rows inserted (dedupe against DB)
  duplicates: number; // already in the database
  prospects: { id: string; companyName: string; status: string }[];
  query: string[];
}

/** Search templates per topic — each runs through web_search. */
const SEARCH_SETS: Record<string, string[]> = {
  it: [
    "IT software companies in Lahore head office contact",
    "software houses in Lahore official website contact email",
  ],
  sales: [
    "call centers BPO companies in Lahore head office contact",
    "sales and marketing companies in Lahore office contact",
  ],
  office: [
    "companies looking for office space for rent in Lahore",
    "companies shifting to new office Lahore commercial",
  ],
};

const STRUCTURE_SYSTEM = `You extract company leads for a commercial real-estate agency in Lahore, Pakistan (City Line Property) that rents out office floors.

From the given web-search results, list REAL companies located in or around Lahore, Pakistan that could plausibly rent office space: IT & software firms, software houses, BPO / call centers, sales & marketing agencies, exporters, trading firms, private clinics-groups, academies. 10 to 16 companies maximum.

EXCLUDE completely: job boards, company directories / listing sites (rozee, olx, yellow pages...), news articles, universities, government bodies, NGOs, hospitals, schools, one-person freelancer profiles, and any company clearly NOT in the Lahore area.

For every company output exactly these fields:
- companyName: legal/brand name
- industry: short, e.g. "IT & software", "BPO / call center", "sales & marketing"
- website: their own domain if it appears (https://...), else ""
- email: ONLY if a company email appears in the snippets (never invent, never guess patterns), else ""
- phone: ONLY if it appears in the snippets, else ""
- address: area/street if it appears, else ""
- size: headcount hint ONLY if it appears (e.g. "50-200 staff"), else ""
- sourceUrl: the search-result URL where you found the company

Rules: never invent emails, phones or websites. Empty string is better than a guess. Companies already seen earlier in the conversation must be listed only once.

Return ONLY a JSON array — no prose, no code fences.`;

function stripFences(text: string): string {
  return text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

async function runSearch(query: string): Promise<
  Array<{ name: string; snippet: string; url: string }>
> {
  await ensureZaiConfig();
  const zai = await ZAI.create();
  const results = await zai.functions.invoke("web_search", { query, num: 10 });
  return (Array.isArray(results) ? results : []).map((r) => ({
    name: String(r.name ?? ""),
    snippet: String(r.snippet ?? "").slice(0, 400),
    url: String(r.url ?? ""),
  }));
}

async function structureResults(
  query: string,
  results: Array<{ name: string; snippet: string; url: string }>
): Promise<FoundProspect[]> {
  if (results.length === 0) return [];
  await ensureZaiConfig();
  const zai = await ZAI.create();
  const completion = await zai.chat.completions.create({
    messages: [
      { role: "assistant", content: STRUCTURE_SYSTEM },
      {
        role: "user",
        content: [
          `SEARCH USED: ${query}`,
          "SEARCH RESULTS:",
          results
            .map((r, i) => `${i + 1}. ${r.name}\n   ${r.snippet}\n   ${r.url}`)
            .join("\n"),
        ].join("\n"),
      },
    ],
    thinking: { type: "disabled" },
    ...(isEnvConfigured() ? { model: process.env.ZAI_MODEL || DEFAULT_ENV_MODEL } : {}),
  });

  const raw = stripFences(completion.choices[0]?.message?.content ?? "");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const m = raw.match(/\[[\s\S]*\]/);
    if (!m) return [];
    try {
      parsed = JSON.parse(m[0]);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];

  const out: FoundProspect[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const name = String(o.companyName ?? o.name ?? "").trim();
    if (!name || name.length > 120) continue;
    const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      companyName: name,
      industry: String(o.industry ?? "").trim().slice(0, 80),
      website: String(o.website ?? "").trim().slice(0, 200),
      email: String(o.email ?? "").trim().slice(0, 160),
      phone: String(o.phone ?? "").trim().slice(0, 40),
      address: String(o.address ?? "").trim().slice(0, 200),
      size: String(o.size ?? "").trim().slice(0, 60),
      sourceUrl: String(o.sourceUrl ?? "").trim().slice(0, 400),
    });
  }
  return out;
}

/** Website host for dedupe ("" when no site). */
function hostOf(website: string): string {
  try {
    return new URL(website).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function normName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Run the finder: web searches + AI structuring + DB dedupe + insert.
 * `query` overrides the built-in topic searches (owner can steer).
 */
export async function findProspects(topic = "it", queryOverride?: string): Promise<FindResult> {
  const queries = queryOverride
    ? [queryOverride, `${queryOverride} Lahore contact`]
    : (SEARCH_SETS[topic] ?? SEARCH_SETS.it);

  const collected: FoundProspect[] = [];
  const seenGlobal = new Set<string>();
  for (const q of queries) {
    try {
      const results = await runSearch(q);
      const found = await structureResults(q, results);
      for (const f of found) {
        const key = normName(f.companyName) || hostOf(f.website);
        if (!key || seenGlobal.has(key)) continue;
        seenGlobal.add(key);
        collected.push({ ...f, sourceUrl: f.sourceUrl || "" });
      }
    } catch (e) {
      console.error("b2b search step failed", q, e);
    }
  }

  // Dedupe against the database (tiny dataset — compare in JS).
  const existing = await db.b2BProspect.findMany({
    select: { companyName: true, website: true },
  });
  const nameSet = new Set(existing.map((r) => normName(r.companyName)));
  const hostSet = new Set(
    existing.map((r) => hostOf(r.website)).filter(Boolean) as string[]
  );

  const fresh: FoundProspect[] = [];
  let duplicates = 0;
  for (const f of collected) {
    const key = normName(f.companyName);
    const host = hostOf(f.website);
    const dupe =
      (key && nameSet.has(key)) || (host ? hostSet.has(host) : false);
    if (dupe) {
      duplicates++;
      continue;
    }
    if (key) nameSet.add(key); // also dedupe within this batch
    if (host) hostSet.add(host);
    fresh.push(f);
  }

  if (fresh.length === 0) {
    return { found: collected.length, added: 0, duplicates, prospects: [], query: queries };
  }

  const rows = await db.b2BProspect.createManyAndReturn({
    data: fresh.map((f) => ({
      companyName: f.companyName,
      industry: f.industry,
      website: f.website,
      email: f.email,
      phone: f.phone,
      address: f.address,
      size: f.size,
      city: "Lahore",
      sourceUrl: f.sourceUrl,
      sourceQuery: queries.join(" | ").slice(0, 300),
    })),
    select: { id: true, companyName: true, status: true },
  });

  return {
    found: collected.length,
    added: rows.length,
    duplicates,
    prospects: rows,
    query: queries,
  };
}

/** Activity entry types for B2BProspect timelines. */
export type ProspectActivityType =
  | "status"
  | "note"
  | "pitch"
  | "email"
  | "found"
  | string;

const PITCH_SYSTEM = `You write short B2B emails for City Line Property, a real estate agency in Etihad Town Phase 1, Lahore, Pakistan (office: 151-C Etihad Town Phase 1; phone/WhatsApp 0309 4499940; second line 0321 8422109; website citylineproperty.com.pk; open Mon-Sun 10AM-8PM; email citylineproperty1@gmail.com).

The agency leases COMMERCIAL FLOORS / OFFICE SPACE to companies (IT, software, BPO, call centers, sales & marketing firms) in Etihad Town Phase 1 and nearby main-road commercial buildings in Lahore.

Write ONE email to the company given by the user. STRICT RULES:
1. First line exactly: Subject: <concise subject>
2. Then one blank line, then the body (plain text, under 160 words).
3. Personalize: address the company by name, reference their industry (and team size when known — bigger teams get the "whole floor" angle, smaller teams "shared/flexible floor plates").
4. Offer: we lease out commercial floors and office units in Etihad Town Phase 1 and nearby commercial buildings; tell us your team size and budget and we will shortlist 2-3 verified options within 24 hours; site visits any day 10AM-8PM.
5. NEVER invent specific buildings, prices, floor numbers or square footage. Generic sizes ("1,000-5,000 sqft options") are fine; specific numbers are not.
6. End with: warm regards, City Line Property, phone 0309 4499940 (call / WhatsApp), citylineproperty.com.pk.
7. Tone: professional Pakistani business English, direct, no hype words, no emoji, no markdown.
8. Return ONLY the email text — no explanations, no quotes, no "Body:" label.`;

export interface PitchDraft {
  email: string; // full text: "Subject: ...\n\n<body>"
  subject: string;
  body: string;
}

/** Generate (and persist) the AI pitch email for one prospect. */
export async function generatePitchEmail(
  prospect: {
    id: string;
    companyName: string;
    industry: string;
    website: string;
    size: string;
    address: string;
  }
): Promise<PitchDraft> {
  await ensureZaiConfig();
  const zai = await ZAI.create();
  const completion = await zai.chat.completions.create({
    messages: [
      { role: "assistant", content: PITCH_SYSTEM },
      {
        role: "user",
        content: [
          `Company: ${prospect.companyName}`,
          prospect.industry ? `Industry: ${prospect.industry}` : null,
          prospect.size ? `Team size: ${prospect.size}` : null,
          prospect.address ? `Their address: ${prospect.address}` : null,
          prospect.website ? `Their website: ${prospect.website}` : null,
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ],
    thinking: { type: "disabled" },
    ...(isEnvConfigured() ? { model: process.env.ZAI_MODEL || DEFAULT_ENV_MODEL } : {}),
  });

  let text = (completion.choices[0]?.message?.content ?? "")
    .trim()
    .replace(/^```[a-z]*\n?/i, "")
    .replace(/\n?```$/i, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text) throw new Error("Empty AI response");

  // Normalise the subject line and split for mailto links.
  const m = text.match(/^subject\s*:\s*(.+)$/im);
  let subject = m?.[1]?.trim() ?? `Office space in Etihad Town Phase 1 — for ${prospect.companyName}`;
  if (m) text = (text.slice(0, m.index ?? 0) + text.slice((m.index ?? 0) + m[0].length)).trim();
  const body = text;

  const email = `Subject: ${subject}\n\n${body}`;

  await db.b2BProspect.update({
    where: { id: prospect.id },
    data: { pitchDraft: email, pitchAt: new Date() },
  });
  await appendProspectActivity(prospect.id, {
    type: "pitch",
    detail: `AI pitch email drafted (${subject.slice(0, 60)})`,
  });

  return { email, subject, body };
}
