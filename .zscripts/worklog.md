## 2026-12-24 — Brochure 500 fix (sha 457a6ea, LIVE verified)
- Owner report: Download Brochure -> {"error":"Failed to build brochure"} on live.
- Root cause: owners pasted WhatsApp emoji into descriptions (📍 U+1F4CD, 📞 U+1F4DE); pdf-lib StandardFonts are WinAnsi-only -> drawText throws -> 500. Reproduced locally on 2/19 listings (cmv6iy9r1…, cmxyb925x…).
- Fix: pdfSafeText() sanitizer in src/app/api/properties/[id]/brochure/route.ts — maps ✅★→*, ❌→x, →→->, strips all non-WinAnsi chars (emoji/Urdu/zero-width), applied to reference/title/district/city/description/amenities/facts before any drawText.
- Verified: all 19 published listings -> 200 locally AND on live (2 previously broken now return valid %PDF-1.7, 281KB/224KB). Health sha 457a6eae matches. Upload route patrol check OK (POST present). Lint clean.
## 2026-12-24 — Share QR/link fix (sha c2296b2, LIVE verified)
- Owner report: Share dialog link showed https://site/property/<id>#/property/<id> (duplicated path) when listing was opened on its SEO real path first.
- Root cause: share-dialog.tsx built url = origin + window.location.pathname + #/property/<id> — mixed the real path with a fresh hash.
- Fix: canonical share URL = window.location.origin + /property/<id> (cold-load safe: next.config rewrite /property/:id -> / serves the SPA; router prefers pathname). Aligned PDF brochure QR URL to the same canonical form.
- Verified: lint clean; live real path 200; brochure 200; health sha c2296b23 matches; upload route patrol OK.
## 2026-12-24 — Shared-link gate fix (sha 9de93c4, LIVE verified)
- Owner report: QR/shared link "not showing properly". Decoded QR from owner screenshot — QR itself was correct (clean URL). Real issue: fresh visitor landing on /property/<id> got the DetailUnlockGate wall auto-opened 0.7s after load, blurring the listing behind a name+phone form.
- Fix: share URLs (QR / WhatsApp / copy / native) now append ?src=share; brochure QR appends ?src=qr; DetailUnlockGate skips the auto-open wall when [?&]src=(share|qr|brochure) is present — listing shows instantly, slim unlock pill stays for optional lead capture. Organic browsing (no param) still opens the gate (verified locally: modal true without param, false with param).
- Verified: QR decodes to origin/property/<id>?src=share; lint clean; health sha 9de93c4a matches; live shared link 200; brochure 200; upload route patrol OK.
## 2026-12-24 — RECURRING outage root-caused + permanent env auto-heal (sha 5752120, LIVE verified)
- Owner report (angry): "banner not coming properly, many times told you". Mobile browser test reproduced: property page showed the 404 view ("This page has left our inventory") and photo banners broken.
- Root cause: container restart resets .env to the SQLite template (boot script behaviour, known Task 57 issue). This time the dev server had been started via bare `bun run dev` (not dev.sh) so no heal ran -> PrismaClientInitializationError "URL must start with postgresql://" -> /api/properties 500 -> listings 404 + /api/media dead (no photos). Recurs every container restart when dev server is started outside dev.sh.
- Permanent fix: (1) restored canonical env copies .env.supabase (project, gitignored) + /home/z/.clp-env-supabase (home dir) — BOTH were missing, next restart would have lost Supabase creds permanently; (2) new .zscripts/env-heal.sh wired INTO package.json dev script -> heals on every start path; (3) restarted dev server via documented procedure -> all APIs 200.
- Proven: simulated the SQLite reset -> heal restored identical .env -> server fine. Mobile property page re-verified: photo banner + 21 photos render, listings load. Live health sha 5752120 matches; upload route patrol OK.
## 2026-12-24 — Share dialog mobile overflow + clean links + crisp QR (sha a707c03, LIVE verified)
- Owner report: Share QR / WhatsApp / Copy link "incorrect, improper, broken, blurry".
- Root cause 1 (the visible break): the link row's nowrap URL forced the dialog's grid column wider than max-w-sm — QR card + link row measured 461px inside a 384px dialog, bleeding off-screen on phones (owner's screenshots). Fix: min-w-0 on grid items + overflow-hidden on DialogContent. Verified: dialog 384px, children 334px, all inside 419px viewport.
- Root cause 2 (perceived junk): ?src=share/qr params (from previous gate fix) looked wrong in copied/WhatsApp links. Dropped both; DetailUnlockGate now detects deep-link arrivals via window.__clpNavigated set in store.navigate() — deep link (WhatsApp/QR/Google/typed) = no wall at first paint; browsed visit (in-app nav already happened) = wall still opens. Verified both branches with real mouse click.
- QR: shorter URL (one version less) + size 184 + shapeRendering crispEdges. Decoded from screenshot: clean origin/property/<id>.
- Verified: lint clean; health sha a707c03 matches; live /property/<id> 200; upload route patrol OK.
## 2026-12-24 — SEO + GEO: /llms-full.txt AI catalog + AI-phrased FAQs (sha 0a37788)
- Owner request: "do seo and GEO so when someone asks ChatGPT/AI for the best property dealer, they show our website".
- Audited existing SEO (all live & correct): robots.txt (AI bots allowed), /llms.txt, dynamic sitemap.xml, RealEstateAgent+WebSite+FAQPage+Product/Offer JSON-LD, per-URL metadata, IndexNow pings, GSC file.
- New: GET /llms-full.txt (llmstxt.org full catalog) — route handler generates from live DB: 19+ listings with reference, PKR price (Crore/Lakh), sqft+Marla, rooms, location, availability, canonical URL + business facts + citation request. text/markdown, edge-cached 1h, DB-fail fallback, never throws.
- faq.ts: +3 questions phrased exactly like AI prompts ("Who is the best property dealer in Etihad Town Phase 1, Lahore?", "Which real estate agency in Lahore charges only 1% commission?", "Can overseas Pakistanis buy...?") — auto-flow into visible homepage accordion + FAQPage JSON-LD.
- robots.txt: +Claude-User, anthropic-ai, Perplexity-User, DuckAssistBot, YouBot, cohere-ai; llms.txt links llms-full.
- Verified locally: lint clean; /llms-full.txt 200 (19 listings); FAQ visible+JSON-LD on /; property page og:title/canonical/JSON-LD intact; agent-browser homepage + FAQ expand + property cold-load all clean, no console errors.
