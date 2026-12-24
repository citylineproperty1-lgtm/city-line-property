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
