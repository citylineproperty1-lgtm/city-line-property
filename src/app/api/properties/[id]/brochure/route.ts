import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { serializeProperty } from "@/lib/serialize";
import { categoryLabel } from "@/lib/types";
import { BUSINESS, formatAreaBoth } from "@/lib/business";
import { formatPKR, formatDate } from "@/lib/format";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from "pdf-lib";
import sharp from "sharp";
import QRCode from "qrcode";
import { readFile } from "fs/promises";
import path from "path";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Printable PDF brochure for one listing (Share → Brochure / agent handouts /
 * WhatsApp sending). Pure-JS pdf-lib + sharp for the cover crop + qrcode for
 * the scan-to-open QR — everything runs serverless-safe on Vercel.
 */

const A4 = { W: 595.28, H: 841.89 };
const M = 36; // page margin

const BRAND = rgb(0.059, 0.463, 0.431); // teal-700 (#0F766E)
const BRAND_DARK = rgb(0.031, 0.267, 0.247); // deep teal (#08443F)
const INK = rgb(0.055, 0.09, 0.165); // slate-900-ish
const MUTED = rgb(0.42, 0.47, 0.55); // slate-500-ish
const LINE = rgb(0.87, 0.9, 0.92);
const WHITE = rgb(1, 1, 1);

/**
 * StandardFonts (Helvetica) are WinAnsi-only: owners paste WhatsApp emoji
 * (📍 📞 ✅ ★ …) into titles/descriptions and drawText then throws
 * "WinAnsi cannot encode" → 500. Map the meaningful ones to plain text,
 * strip everything else the encoding cannot carry, collapse the gaps.
 */
const PDF_SYMBOL_MAP: [RegExp, string][] = [
  [/[\u2705\u2611\u2714\u2713]/g, "*"], // ✅ ☑ ✔ ✓ checks → bullet marker
  [/[\u2B50\u2605\u2728]/g, "*"], // ⭐ ★ ✨ stars → asterisk
  [/[\u274C\u274E\u2716\u26D4]/g, "x"], // ❌ ❎ ✖ ⛔ crosses → x
  [/[\u27A1\u2192\u21D2]/g, "->"], // → ⇒ arrows
  [/\u00AE/g, "(R)"],
];
// Everything StandardFonts CAN encode: ASCII + CP1252 specials + Latin-1.
const PDF_SAFE_RE =
  /[^\x00-\x7F\u00A0-\u00FF\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]/g;

function pdfSafeText(input: string): string {
  if (!input) return "";
  let t = String(input);
  for (const [re, to] of PDF_SYMBOL_MAP) t = t.replace(re, to);
  t = t
    .replace(/[\u200B-\u200F\u200D\u202A-\u202E\uFE0E\uFE0F]/g, "") // zero-width / bidi / variation selectors
    .replace(PDF_SAFE_RE, "") // emoji, Urdu/Arabic, stray symbols …
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n");
  return t.trim();
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split(/\s*\n\s*/)) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
      } else {
        if (line) lines.push(line);
        // A single over-long word still goes on its own line.
        line = w;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** Canonical public origin — the QR must always point at the real site. */
function siteOrigin(req: NextRequest): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  if (host.includes("citylineproperty.com.pk")) return "https://www.citylineproperty.com.pk";
  if (host) {
    const proto = req.headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    return `${proto}://${host}`;
  }
  return "https://www.citylineproperty.com.pk";
}

/**
 * Cover photo, pre-cropped by sharp to the exact brochure hero ratio.
 * Handles both image sources the site uses:
 *  - /api/media/<id>  → DB-stored uploads (admin-uploaded photos)
 *  - /images/…        → static files from /public (seeded listings)
 */
async function loadHeroImage(
  firstImage: string,
  origin: string
): Promise<{ bytes: Uint8Array; ext: "jpg" | "png" } | null> {
  try {
    let raw: Buffer | null = null;
    const m = firstImage.match(/^\/api\/media\/([^/?]+)/);
    if (m) {
      const id = m[1].replace(/\.(pdf|jpe?g|png|webp|avif)$/i, "");
      const row = await db.mediaFile.findUnique({ where: { id } });
      if (!row) return null;
      raw = Buffer.from(row.data, "base64");
    } else if (/^https?:\/\//.test(firstImage)) {
      const res = await fetch(firstImage, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) return null;
      raw = Buffer.from(await res.arrayBuffer());
    } else {
      // Static public asset — try CDN fetch first (serverless-safe),
      // then the local public folder (self-hosted / dev).
      try {
        const res = await fetch(`${origin}${firstImage}`, { signal: AbortSignal.timeout(10000) });
        if (res.ok) raw = Buffer.from(await res.arrayBuffer());
      } catch {
        /* fall through to fs */
      }
      if (!raw) {
        raw = await readFile(path.join(process.cwd(), "public", firstImage));
      }
    }
    if (!raw) return null;
    const jpeg = await sharp(raw)
      .rotate() // honour EXIF orientation
      .resize(1400, 800, { fit: "cover", position: "centre" })
      .jpeg({ quality: 82 })
      .toBuffer();
    return { bytes: new Uint8Array(jpeg), ext: "jpg" };
  } catch (err) {
    console.error("brochure: hero image load failed", err);
    return null;
  }
}

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await ctx.params;
    const row = await db.property.findFirst({
      where: { OR: [{ id }, { slug: id }], published: true },
    });
    if (!row) {
      return NextResponse.json({ error: "Property not found" }, { status: 404 });
    }
    const raw = serializeProperty(row);
    // Sanitise every owner-entered string BEFORE it reaches a WinAnsi font.
    const p = {
      ...raw,
      reference: pdfSafeText(raw.reference),
      title: pdfSafeText(raw.title),
      district: pdfSafeText(raw.district),
      city: pdfSafeText(raw.city),
      description: pdfSafeText(raw.description),
      amenities: raw.amenities.map((a: string) => pdfSafeText(a)).filter(Boolean),
    };

    const pdf = await PDFDocument.create();
    const page = pdf.addPage([A4.W, A4.H]);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const reg = await pdf.embedFont(StandardFonts.Helvetica);
    // Clean canonical URL for the QR — short = low-density = sharp scan.
    // The detail gate skips its auto-opening wall for deep-link arrivals
    // on its own, so no tracking param is needed here.
    const pageUrl = `${siteOrigin(req)}/property/${p.id}`;

    /* ---------------- Header band ---------------- */
    const HEADER_H = 62;
    page.drawRectangle({ x: 0, y: A4.H - HEADER_H, width: A4.W, height: HEADER_H, color: BRAND });
    page.drawText("CITY LINE PROPERTY", {
      x: M,
      y: A4.H - HEADER_H + 32,
      size: 17,
      font: bold,
      color: WHITE,
    });
    page.drawText(`${BUSINESS.taglineUpper}  ·  ${BUSINESS.commissionLine}`, {
      x: M,
      y: A4.H - HEADER_H + 17,
      size: 8.5,
      font: reg,
      color: rgb(0.78, 0.92, 0.89),
    });
    // Right chip: direct dealing note
    const chip = "DIRECT DEALING · NO MIDDLEMEN";
    const chipW = bold.widthOfTextAtSize(chip, 7.5) + 16;
    page.drawRectangle({
      x: A4.W - M - chipW,
      y: A4.H - HEADER_H + 20,
      width: chipW,
      height: 22,
      color: BRAND_DARK,
    });
    page.drawText(chip, {
      x: A4.W - M - chipW + 8,
      y: A4.H - HEADER_H + 27,
      size: 7.5,
      font: bold,
      color: WHITE,
    });

    /* ---------------- Hero image ---------------- */
    const HERO_H = 230;
    const heroY = A4.H - HEADER_H - 14 - HERO_H;
    let hero: PDFImage | null = null;
    if (p.images.length > 0) {
      const img = await loadHeroImage(p.images[0], siteOrigin(req));
      if (img) {
        hero = img.ext === "png" ? await pdf.embedPng(img.bytes) : await pdf.embedJpg(img.bytes);
      }
    }
    if (hero) {
      page.drawImage(hero, { x: M, y: heroY, width: A4.W - M * 2, height: HERO_H });
    } else {
      page.drawRectangle({ x: M, y: heroY, width: A4.W - M * 2, height: HERO_H, color: rgb(0.93, 0.96, 0.95) });
      page.drawText("City Line Property", {
        x: M + (A4.W - M * 2) / 2 - 60,
        y: heroY + HERO_H / 2,
        size: 14,
        font: bold,
        color: BRAND,
      });
    }
    // Status ribbon (top-left of the hero)
    const stateLabel =
      p.listingState === "AVAILABLE" ? "AVAILABLE" : p.listingState === "RESERVED" ? "RESERVED" : p.listingState === "SOLD" ? "SOLD" : "RENTED";
    const stateW = bold.widthOfTextAtSize(stateLabel, 8) + 14;
    page.drawRectangle({
      x: M,
      y: heroY + HERO_H - 24,
      width: stateW,
      height: 20,
      color: p.listingState === "AVAILABLE" ? BRAND : rgb(0.85, 0.33, 0.2),
    });
    page.drawText(stateLabel, {
      x: M + 7,
      y: heroY + HERO_H - 18,
      size: 8,
      font: bold,
      color: WHITE,
    });

    /* ---------------- Title / ref / price ---------------- */
    let y = heroY - 30;
    const titleLines = wrapText(p.title, bold, 16, A4.W - M * 2).slice(0, 2);
    for (const line of titleLines) {
      page.drawText(line, { x: M, y, size: 16, font: bold, color: INK });
      y -= 21;
    }
    page.drawText(
      `Ref ${p.reference}  ·  ${categoryLabel(p.type)}  ·  ${p.district}, ${p.city}  ·  Listed ${formatDate(p.createdAt)}`,
      { x: M, y: y + 4, size: 9, font: reg, color: MUTED }
    );
    y -= 34;
    const priceText = formatPKR(p.price, p.status === "RENT");
    page.drawText(priceText, { x: M, y, size: 22, font: bold, color: BRAND });
    if (p.status === "RENT") {
      const w = bold.widthOfTextAtSize(priceText, 22);
      page.drawText("per month", { x: M + w + 8, y: y + 4, size: 10, font: reg, color: MUTED });
    }
    const statusNote = `${p.status === "RENT" ? "For Rent" : "For Sale"}  ·  ${p.listingState === "AVAILABLE" ? "Open for offers" : stateLabel}`;
    page.drawText(statusNote, {
      x: A4.W - M - reg.widthOfTextAtSize(statusNote, 9),
      y: y + 6,
      size: 9,
      font: reg,
      color: MUTED,
    });

    /* ---------------- Facts grid ---------------- */
    y -= 22;
    const facts: { label: string; value: string }[] = [
      { label: "Category", value: pdfSafeText(categoryLabel(p.type)) },
      { label: "Bedrooms", value: p.beds > 0 ? `${p.beds}` : "—" },
      { label: "Bathrooms", value: p.baths > 0 ? `${p.baths}` : "—" },
      { label: "Size", value: pdfSafeText(formatAreaBoth(p.area)) },
    ];
    const colW = (A4.W - M * 2 - 3 * 10) / 4;
    const boxH = 44;
    facts.forEach((f, i) => {
      const x = M + i * (colW + 10);
      page.drawRectangle({ x, y: y - boxH, width: colW, height: boxH, color: rgb(0.965, 0.975, 0.972), borderColor: LINE, borderWidth: 0.8 });
      page.drawText(f.value.slice(0, 24), { x: x + 10, y: y - 17, size: 10.5, font: bold, color: INK, maxWidth: colW - 20 });
      page.drawText(f.label.toUpperCase(), { x: x + 10, y: y - 34, size: 7, font: bold, color: MUTED });
    });
    y -= boxH + 24;

    /* ---------------- Description (left) + QR (right) ---------------- */
    const QR_SIZE = 104;
    const descWidth = A4.W - M * 2 - QR_SIZE - 24;
    const descLines = wrapText(p.description, reg, 9.5, descWidth).slice(0, 12);
    page.drawText("ABOUT THIS PROPERTY", { x: M, y, size: 8.5, font: bold, color: BRAND });
    let dy = y - 16;
    for (const line of descLines) {
      page.drawText(line, { x: M, y: dy, size: 9.5, font: reg, color: rgb(0.28, 0.32, 0.39) });
      dy -= 13.5;
    }

    // QR — scan to open the live listing (right column, aligned with the
    // description block below the facts row)
    const qrBoxX = A4.W - M - QR_SIZE;
    const qrImageY = y - QR_SIZE; // image top edge touches the section top
    page.drawRectangle({
      x: qrBoxX - 8,
      y: qrImageY - 42,
      width: QR_SIZE + 16,
      height: QR_SIZE + 56,
      color: rgb(0.965, 0.975, 0.972),
      borderColor: LINE,
      borderWidth: 0.8,
    });
    try {
      const qrPng = await QRCode.toBuffer(pageUrl, { width: 480, margin: 1, errorCorrectionLevel: "M" });
      const qrImg = await pdf.embedPng(new Uint8Array(qrPng));
      page.drawImage(qrImg, { x: qrBoxX, y: qrImageY, width: QR_SIZE, height: QR_SIZE });
    } catch (err) {
      console.error("brochure: qr generation failed", err);
    }
    page.drawText("SCAN TO VIEW", {
      x: qrBoxX + (QR_SIZE - bold.widthOfTextAtSize("SCAN TO VIEW", 7.5)) / 2,
      y: qrImageY - 16,
      size: 7.5,
      font: bold,
      color: INK,
    });
    page.drawText("online listing", {
      x: qrBoxX + (QR_SIZE - reg.widthOfTextAtSize("online listing", 7)) / 2,
      y: qrImageY - 27,
      size: 7,
      font: reg,
      color: MUTED,
    });

    /* ---------------- Amenities ---------------- */
    y = Math.min(dy - 24, qrImageY - 62);
    if (p.amenities.length > 0) {
      page.drawText("AMENITIES & FEATURES", { x: M, y, size: 8.5, font: bold, color: BRAND });
      y -= 16;
      const amenityLines = p.amenities.slice(0, 8);
      const half = Math.ceil(amenityLines.length / 2);
      const col2X = M + (A4.W - M * 2) / 2 + 6;
      const bullets = (items: string[], x: number, startY: number) => {
        let ay = startY;
        for (const a of items) {
          page.drawText("•", { x, y: ay, size: 9.5, font: bold, color: BRAND });
          page.drawText(a.slice(0, 44), { x: x + 12, y: ay, size: 9.5, font: reg, color: rgb(0.28, 0.32, 0.39) });
          ay -= 14.5;
        }
        return ay;
      };
      const endA = bullets(amenityLines.slice(0, half), M, y);
      const endB = amenityLines.length > half ? bullets(amenityLines.slice(half), col2X, y) : y;
      y = Math.min(endA, endB) - 4;
    }

    /* ---------------- Footer band ---------------- */
    const FOOTER_H = 64;
    page.drawRectangle({ x: 0, y: 0, width: A4.W, height: FOOTER_H, color: BRAND_DARK });
    page.drawText(
      `${BUSINESS.officeAddress}  ·  ${BUSINESS.phonePrimary}  ·  ${BUSINESS.phoneSecondary}`,
      { x: M, y: FOOTER_H - 22, size: 9, font: bold, color: WHITE }
    );
    page.drawText("ONLY 1% COMMISSION", {
      x: A4.W - M - bold.widthOfTextAtSize("ONLY 1% COMMISSION", 9),
      y: FOOTER_H - 22,
      size: 9,
      font: bold,
      color: WHITE,
    });
    page.drawText(`${BUSINESS.email}  ·  ${BUSINESS.hours}`, {
      x: M,
      y: FOOTER_H - 38,
      size: 8.5,
      font: reg,
      color: rgb(0.72, 0.86, 0.83),
    });
    const note = "Direct dealing — no hidden margin, no middlemen";
    page.drawText(note, {
      x: A4.W - M - reg.widthOfTextAtSize(note, 8.5),
      y: FOOTER_H - 38,
      size: 8.5,
      font: reg,
      color: rgb(0.72, 0.86, 0.83),
    });

    const bytes = await pdf.save();
    const filename = `CityLine-${p.reference || p.id}.pdf`;
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(bytes.length),
        "Content-Disposition": `inline; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("GET /api/properties/[id]/brochure", e);
    return NextResponse.json({ error: "Failed to build brochure" }, { status: 500 });
  }
}
