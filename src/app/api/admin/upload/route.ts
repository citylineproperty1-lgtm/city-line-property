import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { guardAdmin } from "@/lib/auth";
import { WATERMARK_LOCKUP_BASE64 } from "@/lib/watermark-lockup";

export const runtime = "nodejs"; // sharp requires the Node runtime
export const dynamic = "force-dynamic";

/**
 * Admin image upload — two pipelines, chosen by the "kind" form field:
 *
 *  kind = "photo" (default) — listing photos & branding assets. Bakes the CLP
 *  watermark into the pixels: like zameen.com, every listing photo carries
 *  the brand mark (45° DIAGONAL, centered — owner spec) so downloaded copies
 *  stay branded. Cap 1920px, JPEG q82.
 *
 *  kind = "tour" — 360° panoramas for a listing's 3D tour (admin drawer,
 *  "3D Tour" section). NO diagonal watermark: the lockup would be stretched
 *  across the whole sphere and look broken. Instead these are kept at a
 *  higher resolution (cap 4096px, 2:1 equirectangular) so the sphere stays
 *  crisp on mobile; served from /api/media/<id> like everything else.
 *
 * Pipeline: EXIF rotate → flatten → cap width → [watermark] → JPEG
 * progressive → stored in the MediaFile table (base64) and served from
 * /api/media/<id> with immutable edge caching.
 */
const MAX_BYTES = 10 * 1024 * 1024; // 10MB raw upload cap
const MAX_WIDTH_PHOTO = 1920; // matches the site photo pipeline
const MAX_WIDTH_TOUR = 4096; // equirectangular panoramas need more pixels
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(req: NextRequest) {
  // sharp is loaded lazily INSIDE the handler — but BEFORE the auth guard.
  // A top-level import of a native module can take down the whole function
  // at cold-start on hosts where the binary fails to resolve (that surfaced
  // as a bare 500 with no JSON body for every upload attempt). Loading it
  // here means any failure returns a readable JSON error instead of an
  // opaque crash. It also makes the unauthenticated 401 probe prove the
  // whole module-load path works on the live deployment.
  let sharp: typeof import("sharp").default;
  try {
    const mod = await import("sharp");
    sharp = ((mod as { default?: typeof mod.default }).default ??
      mod) as typeof mod.default;
  } catch (e) {
    console.error("POST /api/admin/upload — failed to load sharp", e);
    return NextResponse.json(
      {
        error: "Image processing is temporarily unavailable. Please try again later.",
        // Short diagnostic code (error name only — no internals leaked).
        reason: e instanceof Error ? e.name : "unknown",
      },
      { status: 503 }
    );
  }

  const unauthorized = await guardAdmin();
  if (unauthorized) return unauthorized;

  let file: File | null = null;
  let kind = "photo";
  try {
    const fd = await req.formData();
    const candidate = fd.get("file");
    if (candidate instanceof File) file = candidate;
    const k = fd.get("kind");
    if (typeof k === "string" && k === "tour") kind = "tour";
  } catch {
    return NextResponse.json({ error: "Malformed upload. Please try again." }, { status: 400 });
  }
  if (!file) {
    return NextResponse.json({ error: "No file received." }, { status: 400 });
  }
  if (!ALLOWED.has(file.type)) {
    return NextResponse.json(
      { error: "Only JPG, PNG or WebP images are allowed." },
      { status: 415 }
    );
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Image is too large (max 10MB)." }, { status: 413 });
  }

  try {
    const raw = Buffer.from(await file.arrayBuffer());
    const maxWidth = kind === "tour" ? MAX_WIDTH_TOUR : MAX_WIDTH_PHOTO;

    // 1) Orient by EXIF, flatten any transparency onto white, cap width.
    const base = sharp(raw, { failOn: "none" })
      .rotate()
      .flatten({ background: "#ffffff" })
      .resize({ width: maxWidth, withoutEnlargement: true });
    const resized = await base.toBuffer();

    // 2) Photo pipeline only — watermark geometry: 45° DIAGONAL center mark
    //    (owner spec): bigger, light-weight, rotated mark. The lockup asset
    //    is a tight-cropped square (text runs corner to corner), so size it
    //    by the frame HEIGHT (h*0.92, width-capped at w*0.85) so the
    //    diagonal always fits inside the photo. Same rules as the batch
    //    script. Tour panoramas skip this entirely.
    let out: Buffer;
    if (kind === "tour") {
      out = await sharp(resized)
        .jpeg({ quality: 80, progressive: true, mozjpeg: true })
        .toBuffer();
    } else {
      const lockupBuffer = Buffer.from(WATERMARK_LOCKUP_BASE64, "base64");
      const meta = await sharp(resized).metadata();
      const w = meta.width ?? MAX_WIDTH_PHOTO;
      const h = meta.height ?? Math.round((meta.width ?? 1) * 1.0);
      const lockupW = Math.min(
        1200,
        Math.max(220, Math.min(Math.round(w * 0.85), Math.round(h * 0.92)))
      );
      const lockup = await sharp(lockupBuffer)
        .resize({ width: lockupW })
        .png()
        .toBuffer();
      const lm = await sharp(lockup).metadata();
      const left = Math.round((w - lockupW) / 2);
      const top = Math.round((h - (lm.height ?? 1)) / 2);
      out = await sharp(resized)
        .composite([{ input: lockup, left, top }])
        .jpeg({ quality: 82, progressive: true, mozjpeg: true })
        .toBuffer();
    }

    const row = await db.mediaFile.create({
      data: {
        filename:
          (file.name || (kind === "tour" ? "panorama.jpg" : "photo.jpg")).replace(
            /\.[a-z0-9]+$/i,
            ""
          ) + ".jpg",
        mime: "image/jpeg",
        size: out.length,
        data: out.toString("base64"),
      },
      select: { id: true },
    });

    return NextResponse.json({ ok: true, path: `/api/media/${row.id}` });
  } catch (e) {
    console.error("POST /api/admin/upload", e);
    return NextResponse.json(
      { error: "Could not process this image — try a different file." },
      { status: 500 }
    );
  }
}
