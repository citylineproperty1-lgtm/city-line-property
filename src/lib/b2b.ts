import { db } from "@/lib/db";
import ZAI from "z-ai-web-dev-sdk";
import { DEFAULT_ENV_MODEL, ensureZaiConfig, isEnvConfigured } from "@/lib/zai-config";
import { appendProspectActivity } from "@/lib/prospect-activity";

/**
 * Phase 2 — B2B finder (leasing commercial floors, shops and showrooms to
 * businesses of EVERY kind: IT firms, stores & brands, banks, clinics,
 * schools, restaurants, showrooms, exporters, gyms, services...).
 *
 * Pipeline: web search (z-ai SDK `web_search` function) → LLM structuring
 * (results → clean company cards, job boards/directories/news excluded) →
 * email harvesting straight from company websites (info@ / contact@ …) →
 * de-duplicated persistence in the B2BProspect table → per-prospect AI pitch
 * email the admin sends via SMTP.
 *
 * "Find maximum emails": every finder run uses a TIME BUDGET and rotates
 * through a large query pool (shuffled each run), plus fetches each new
 * company's website (homepage → /contact → /about) and extracts real email
 * addresses with regex. Press "Find companies" again to cover more queries.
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
  emailsFound: number; // new rows that carry an email (search + harvest)
  harvestFilled: number; // emails recovered from company websites this run
  prospects: { id: string; companyName: string; status: string }[];
  query: string[];
}

/** Topic keys the finder API accepts. */
export const TOPIC_LIST = [
  "all",
  "retail",
  "banks",
  "b2c",
  "it",
  "sales",
  "food",
  "health",
  "education",
  "auto",
  "industry",
  "services",
  "office",
] as const;

/** Search templates per topic — each runs through web_search. The "all"
 * pool is deliberately large (30+): the finder runs inside a time budget and
 * picks a random slice each run, so repeated presses / deep finds / daily
 * cron auto-grow keep covering new queries and accumulating emails. */
const SEARCH_SETS: Record<string, string[]> = {
  all: [
    // email-biased generic sweeps
    "Lahore companies info@ contact@ email address list",
    "Lahore businesses official website contact us email",
    "Lahore trade companies head office contact email",
    // IT
    "software houses in Lahore official website contact email",
    "IT companies Gulberg Lahore contact email",
    // retail / brands
    "clothing brands Lahore head office contact email",
    "mobile and electronics stores Lahore contact email",
    "furniture and home decor stores Lahore contact email",
    // banks & finance
    "banks Lahore head office contact email",
    "insurance companies Lahore office contact email",
    // food
    "restaurants cafes Lahore official website contact email",
    "bakeries and catering companies Lahore contact email",
    // health
    "private hospitals and clinics Lahore contact email",
    "dental clinics and diagnostic labs Lahore contact email",
    // education
    "private schools academies Lahore contact email",
    "training institutes Lahore contact email",
    // auto
    "car showrooms and auto dealers Lahore contact email",
    // industry
    "textile exporters Lahore factory contact email",
    "manufacturing companies Lahore contact email",
    // services
    "gyms and beauty salons Lahore contact email",
    "travel agencies and event managers Lahore contact email",
    "advertising and printing companies Lahore contact email",
    "security companies and courier services Lahore contact email",
    // sales
    "BPO call centers Lahore contact email",
    // B2C-facing dealers & agents
    "property dealers Lahore contact email",
    "real estate agents Lahore contact email",
    "construction companies and builders Lahore contact email",
    // area sweeps
    "companies DHA Lahore contact email",
    "companies Gulberg Lahore contact email",
    "companies Johar Town Lahore contact email",
  ],
  b2c: [
    "property dealers in Lahore contact email",
    "real estate agents Lahore contact email",
    "real estate brokers Etihad Town Lahore contact",
    "investment consultants Lahore contact email",
    "home builders and contractors Lahore contact email",
    "tutors and home academies Lahore contact email",
  ],
  retail: [
    "clothing brands and boutiques Lahore official website contact email",
    "mobile shops electronics stores Lahore contact email",
    "jewellery footwear brands Lahore head office email",
  ],
  banks: [
    "banks in Lahore head office branch contact email",
    "insurance and leasing companies Lahore contact email",
    "exchange companies and microfinance banks Lahore contact",
  ],
  it: [
    "IT software companies in Lahore head office contact",
    "software houses in Lahore official website contact email",
  ],
  sales: [
    "call centers BPO companies in Lahore head office contact",
    "sales and marketing companies in Lahore office contact",
  ],
  food: [
    "restaurants and cafes in Lahore official website contact email",
    "bakeries and fast food chains Lahore contact email",
    "catering companies Lahore contact email",
  ],
  health: [
    "private hospitals Lahore official website contact email",
    "dental clinics and diagnostic labs Lahore contact email",
    "pharmacies and medical stores chains Lahore contact email",
  ],
  education: [
    "private schools Lahore official website contact email",
    "academies and tuition centers Lahore contact email",
    "training institutes Lahore contact email",
  ],
  auto: [
    "car showrooms Lahore official website contact email",
    "auto dealers and spare parts traders Lahore contact email",
  ],
  industry: [
    "textile exporters in Lahore contact email",
    "factories and manufacturers Lahore contact email",
    "wholesalers and traders Lahore contact email",
  ],
  services: [
    "gyms and fitness centers Lahore contact email",
    "beauty salons Lahore contact email",
    "event management and travel agencies Lahore contact email",
  ],
  office: [
    "companies looking for office space for rent in Lahore",
    "companies shifting to new office Lahore commercial",
  ],
};

const STRUCTURE_SYSTEM = `You extract business leads for City Line Property, a commercial real-estate agency in Lahore, Pakistan that rents out office floors, retail shops and showrooms.

From the given web-search results, list REAL businesses located in or around Lahore, Pakistan that could rent commercial space — EVERY kind of business counts: IT & software firms, software houses, BPO / call centers, sales & marketing agencies, retail stores, clothing & fashion brands, mobile & electronics shops, jewellers, footwear brands, banks & insurance companies, leasing & finance firms, private hospitals, clinics, dental & diagnostic labs, pharmacies, private schools, academies & training institutes, restaurants, cafés & bakeries, car showrooms & auto dealers, spare-parts traders, textile & garment exporters, factories & manufacturers, wholesalers & traders, gyms, salons & beauty studios, event managers, travel agencies, real-estate agencies, property dealers & individual real-estate agents (their gmail / yahoo addresses count), builders, construction companies, law firms, advertising agencies. Up to 40 companies.

EXCLUDE completely: job boards, company directories / listing sites (rozee, olx, yellow pages...), news articles, universities, government bodies, NGOs, one-person freelancer profiles, and any business clearly NOT in the Lahore area.

For every business output exactly these fields:
- companyName: legal/brand name
- industry: short, e.g. "IT & software", "clothing brand", "bank", "restaurant", "car showroom", "textile exporter"
- website: their own domain if it appears (https://...), else ""
- email: extract EVERY real email address that appears in the snippets for this business (info@, contact@, sales@, gmail addresses — any real one). Prefer the most general one (info@ or contact@ over careers@). NEVER invent, never guess patterns. If none appears, "".
- phone: ONLY if it appears in the snippets, else ""
- address: area/street if it appears, else ""
- size: headcount or branch hint ONLY if it appears (e.g. "50-200 staff"), else ""
- sourceUrl: the search-result URL where you found the business

Rules: never invent emails, phones or websites. Empty string is better than a guess. Businesses already seen earlier in the conversation must be listed only once.

Return ONLY a JSON array — no prose, no code fences.`;

function stripFences(text: string): string {
  return text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

/**
 * The AI sometimes returns several emails joined by commas/spaces; the email
 * column holds ONE address, so keep the first real-looking one.
 */
function firstEmail(raw: string): string {
  const m = raw.match(EMAIL_RE);
  if (!m || !m[0]) return "";
  let e = m[0].toLowerCase().replace(/[.,;:!?)]+$/, "");
  if (e.length < 6 || e.length > 80) return "";
  if (BAD_FILE_EXT.test(e)) return "";
  if (JUNK_EMAIL_PARTS.some((w) => e.includes(w))) return "";
  return e;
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
      email: firstEmail(String(o.email ?? "")),
      phone: String(o.phone ?? "").trim().slice(0, 40),
      address: String(o.address ?? "").trim().slice(0, 200),
      size: String(o.size ?? "").trim().slice(0, 60),
      sourceUrl: String(o.sourceUrl ?? "").trim().slice(0, 400),
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Email harvesting — pull real emails straight from company websites  */
/* ------------------------------------------------------------------ */

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BAD_FILE_EXT = /\.(png|jpe?g|gif|webp|svg|css|js|pdf|woff2?)$/i;
const JUNK_EMAIL_PARTS = [
  "example.com",
  "yourdomain",
  "domain.com",
  "email.com",
  "mail.ma",
  "sentry",
  "wixpress",
  "schema.org",
  "godaddy",
  "sitelock",
  "cloudflare",
  "recaptcha",
  "squarespace",
  "localhost",
  "no-reply",
  "noreply",
  "u00",
];

/** Website host for dedupe ("" when no site). */
function hostOf(website: string): string {
  try {
    return new URL(website.startsWith("http") ? website : `https://${website}`)
      .hostname.replace(/^www\./, "")
      .toLowerCase();
  } catch {
    return "";
  }
}

function normName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function extractEmails(html: string): string[] {
  const found = new Set<string>();
  const text = html.slice(0, 3_000_000);
  for (const m of text.matchAll(EMAIL_RE)) {
    let e = m[0].toLowerCase().replace(/[.,;:!?)]+$/, "");
    if (e.length < 6 || e.length > 80) continue;
    if (BAD_FILE_EXT.test(e)) continue;
    if (JUNK_EMAIL_PARTS.some((w) => e.includes(w))) continue;
    // Must carry a plausible domain part.
    const domain = e.split("@")[1] ?? "";
    if (!domain.includes(".")) continue;
    found.add(e);
  }
  return [...found];
}

const PREFERRED_LOCALS = new Set([
  "info",
  "contact",
  "hello",
  "sales",
  "office",
  "admin",
  "support",
  "marketing",
  "booking",
  "bookings",
  "enquiry",
  "inquiry",
  "care",
  "customercare",
  "media",
  "pr",
]);

function scoreEmail(e: string, host: string): number {
  const [local, domain] = e.split("@");
  let s = 0;
  if (host && domain.endsWith(host)) s += 40;
  else if (/(gmail|yahoo|hotmail|outlook|live)\./.test(domain)) s += 10;
  else s += 20;
  if (PREFERRED_LOCALS.has(local)) s += 15;
  if (/^(careers|hr|jobs|cv)/.test(local)) s += 3;
  return s;
}

async function fetchPage(url: string, timeoutMs: number): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") ?? "";
    if (ct && !ct.includes("html") && !ct.includes("text") && !ct.includes("json")) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 3_000_000) return null; // ignore mega pages
    return new TextDecoder("utf-8", { fatal: false }).decode(buf);
  } catch {
    return null;
  }
}

/**
 * Open a company website (homepage → /contact → /contact-us → /about) and
 * return the best email found, or "" when none. Own-domain info@/contact@
 * style addresses win.
 */
export async function harvestEmailFromSite(website: string): Promise<string> {
  const base = website.startsWith("http") ? website : `https://${website}`;
  const root = base.replace(/\/+$/, "");
  const host = hostOf(root);
  const pages = [root, `${root}/contact`, `${root}/contact-us`, `${root}/about`, `${root}/about-us`];
  let best = "";
  let bestScore = -1;
  for (let i = 0; i < pages.length; i++) {
    // A preferred own-domain address on the homepage is good enough.
    if (bestScore >= 55) break;
    // Extra pages only make sense while nothing strong was found.
    if (i > 0 && bestScore >= 40) break;
    const html = await fetchPage(pages[i], i === 0 ? 9000 : 6500);
    if (!html) continue;
    for (const e of extractEmails(html)) {
      const s = scoreEmail(e, host);
      if (s > bestScore) {
        bestScore = s;
        best = e;
      }
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Finder run                                                          */
/* ------------------------------------------------------------------ */

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Run the finder: web searches + AI structuring + website email harvesting +
 * DB dedupe + insert. Runs inside a soft TIME BUDGET (default 40s) so the
 * HTTP route always answers; each run covers part of the query pool (shuffled
 * for "all"), so pressing "Find companies" again finds more.
 * `query` overrides the built-in topic searches (owner can steer).
 */
export async function findProspects(
  topic = "all",
  queryOverride?: string,
  opts?: { budgetMs?: number; maxHarvestSites?: number }
): Promise<FindResult> {
  const budgetMs = opts?.budgetMs ?? 40_000;
  const maxHarvestSites = opts?.maxHarvestSites ?? 20;
  const startedAt = Date.now();
  const deadline = startedAt + budgetMs;

  const queries = queryOverride
    ? [queryOverride, `${queryOverride} Lahore contact`]
    : shuffle(SEARCH_SETS[topic] ?? SEARCH_SETS.all);

  const collected: FoundProspect[] = [];
  const seenGlobal = new Set<string>();
  const usedQueries: string[] = [];

  for (const q of queries) {
    if (usedQueries.length > 0 && Date.now() > deadline - 8_000) break; // keep tail room
    usedQueries.push(q);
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
    select: { companyName: true, website: true, email: true },
  });
  const nameSet = new Set(existing.map((r) => normName(r.companyName)));
  const hostSet = new Set(
    existing.map((r) => hostOf(r.website)).filter(Boolean) as string[]
  );
  const usedEmails = new Set(
    existing.map((r) => r.email.trim().toLowerCase()).filter(Boolean) as string[]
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

  // One email = one prospect: the AI sometimes reuses a directory email for
  // several agents from the same source page — blank the repeats (the
  // website harvester below can still fill them with the real address).
  for (const f of fresh) {
    const ek = f.email.trim().toLowerCase();
    if (ek) {
      if (usedEmails.has(ek)) f.email = "";
      else usedEmails.add(ek);
    }
  }

  // "Find maximum emails" — open the websites of fresh prospects that came
  // back without an email and pull one straight from their pages.
  let harvestFilled = 0;
  const needHarvest = fresh.filter((f) => !f.email && f.website);
  for (const f of needHarvest.slice(0, maxHarvestSites)) {
    if (Date.now() > deadline - 4_000) break; // leave room for the inserts
    try {
      const e = await harvestEmailFromSite(f.website);
      if (e) {
        f.email = e.slice(0, 160);
        harvestFilled++;
      }
    } catch (e) {
      console.error("b2b email harvest failed", f.website, e);
    }
  }

  if (fresh.length === 0) {
    return {
      found: collected.length,
      added: 0,
      duplicates,
      emailsFound: 0,
      harvestFilled: 0,
      prospects: [],
      query: usedQueries,
    };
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
      sourceQuery: usedQueries.join(" | ").slice(0, 300),
    })),
    select: { id: true, companyName: true, status: true },
  });

  return {
    found: collected.length,
    added: rows.length,
    duplicates,
    emailsFound: fresh.filter((f) => f.email).length,
    harvestFilled,
    prospects: rows,
    query: usedQueries,
  };
}

/**
 * "Fill missing emails" — harvest emails from the websites of prospects that
 * are already in the pipeline but have no email. Time-boxed; returns what it
 * filled so the panel can toast the owner.
 */
export async function harvestMissingEmails(
  limit = 14,
  budgetMs = 40_000
): Promise<{
  checked: number;
  filled: number;
  updates: { id: string; companyName: string; email: string }[];
}> {
  const deadline = Date.now() + budgetMs;
  const targets = await db.b2BProspect.findMany({
    where: { email: "", website: { not: "" } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  const updates: { id: string; companyName: string; email: string }[] = [];
  for (const p of targets) {
    if (updates.length > 0 && Date.now() > deadline - 3_000) break;
    try {
      const e = await harvestEmailFromSite(p.website);
      if (!e) continue;
      await db.b2BProspect.update({ where: { id: p.id }, data: { email: e } });
      await appendProspectActivity(p.id, {
        type: "found",
        detail: `Email found on their website: ${e}`,
      });
      updates.push({ id: p.id, companyName: p.companyName, email: e });
    } catch (e) {
      console.error("harvestMissingEmails failed", p.companyName, e);
    }
  }
  return { checked: targets.length, filled: updates.length, updates };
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

The agency leases COMMERCIAL FLOORS, OFFICE UNITS and RETAIL SHOPS / SHOWROOMS to businesses of every kind in Etihad Town Phase 1 and nearby main-road commercial buildings in Lahore: IT firms, BPOs, sales offices, retail stores and fashion brands (shop / showroom), banks (branch or office), clinics, schools and academies, restaurants and cafes, car showrooms, exporters' sales offices and more.

Write ONE email to the business given by the user. STRICT RULES:
1. First line exactly: Subject: <concise subject>
2. Then one blank line, then the body (plain text, under 160 words).
3. Personalize: address the business by name, reference their trade, and match the offer to their kind — retail stores and brands get the "main-road shop / showroom" angle, banks and bigger firms get the "whole floor" angle, clinics get clinic units, restaurants get a commercial unit with frontage, IT and offices get office floors, everything else gets flexible commercial space.
4. Offer: we lease out commercial floors, offices, shops and showrooms in Etihad Town Phase 1 and nearby commercial buildings; tell us your space need and budget and we will shortlist 2-3 verified options within 24 hours; site visits any day 10AM-8PM.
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
  let subject = m?.[1]?.trim() ?? `Commercial space in Etihad Town Phase 1 — for ${prospect.companyName}`;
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
