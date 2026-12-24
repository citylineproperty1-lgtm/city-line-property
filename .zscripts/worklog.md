## 2026-12-24 — Brochure 500 fix (sha 457a6ea, LIVE verified)
- Owner report: Download Brochure -> {"error":"Failed to build brochure"} on live.
- Root cause: owners pasted WhatsApp emoji into descriptions (📍 U+1F4CD, 📞 U+1F4DE); pdf-lib StandardFonts are WinAnsi-only -> drawText throws -> 500. Reproduced locally on 2/19 listings (cmv6iy9r1…, cmxyb925x…).
- Fix: pdfSafeText() sanitizer in src/app/api/properties/[id]/brochure/route.ts — maps ✅★→*, ❌→x, →→->, strips all non-WinAnsi chars (emoji/Urdu/zero-width), applied to reference/title/district/city/description/amenities/facts before any drawText.
- Verified: all 19 published listings -> 200 locally AND on live (2 previously broken now return valid %PDF-1.7, 281KB/224KB). Health sha 457a6eae matches. Upload route patrol check OK (POST present). Lint clean.
