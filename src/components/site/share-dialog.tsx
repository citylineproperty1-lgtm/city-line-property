"use client";

/**
 * ShareDialog — the property share popup.
 *
 * One dialog, four ways to send a listing onward:
 *  1. QR code — scan with any phone camera, opens the live listing
 *  2. Copy link
 *  3. WhatsApp share (wa.me with a prefilled brief)
 *  4. Native share sheet (mobile) when the browser supports it
 */

import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, ExternalLink, MessageCircle, Share2 } from "lucide-react";
import { toast } from "sonner";
import { BUSINESS, waLink } from "@/lib/business";
import { formatPKR } from "@/lib/format";
import { categoryLabel, type Property } from "@/lib/types";

export function ShareDialog({
  property,
  open,
  onOpenChange,
}: {
  property: Property;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  /* Dialog content only mounts when open (client-side), so reading the
     navigator here is hydration-safe — no state or effect needed. */
  const canNativeShare = open && typeof navigator !== "undefined" && !!navigator.share;

  const url = useMemo(() => {
    if (typeof window === "undefined") return "";
    // Canonical share link: the SEO real path — origin + /property/<id>.
    // Short and clean: reads perfectly in WhatsApp, after Copy, and keeps
    // the QR low-density so it stays sharp and easy to scan.
    return `${window.location.origin}/property/${property.id}`;
  }, [property.id]);

  const shareText = useMemo(
    () =>
      `${property.title} — ${formatPKR(property.price, property.status === "RENT")} · ${property.district}, ${BUSINESS.name}`,
    [property]
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Link copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy — long-press the link below instead.");
    }
  };

  const nativeShare = async () => {
    try {
      await navigator.share({ title: property.title, text: shareText, url });
    } catch {
      /* user cancelled — do nothing */
    }
  };

  const waShare = waLink(`${shareText}\n${url}`, BUSINESS.whatsappNumber);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm overflow-hidden rounded-3xl p-6 sm:p-7" role="dialog" aria-label="Share this property">
        <DialogHeader>
          <DialogTitle className="text-left text-lg font-semibold tracking-tight">
            Share this property
          </DialogTitle>
          <DialogDescription className="text-left text-[13px] leading-relaxed">
            Scan the QR with any phone camera, or send the link to a friend, family
            member or your agent.
          </DialogDescription>
        </DialogHeader>

        {/* QR card — min-w-0: as a grid item it must be allowed to shrink,
            or a wide sibling (the nowrap URL row) stretches the whole grid
            column and the card bleeds off-screen on phones. */}
        <div className="mt-2 flex min-w-0 flex-col items-center rounded-2xl border border-border bg-muted/50 px-4 py-5">
          {url ? (
            <QRCodeSVG
              value={url}
              size={184}
              level="M"
              bgColor="#ffffff"
              fgColor="#0F172A"
              /* Hard pixel edges — no anti-aliasing fuzz, so the code reads
                 crisp on every screen (the "blurry QR" fix). */
              style={{ shapeRendering: "crispEdges" }}
              data-testid="share-qr"
            />
          ) : (
            <div className="h-[184px] w-[184px] animate-pulse rounded-xl bg-muted" aria-hidden />
          )}
          <p className="mt-3 text-[12px] font-medium text-muted-foreground">
            Point the camera — the listing opens instantly
          </p>
        </div>

        {/* Link + copy — min-w-0 lets the row shrink below the URL's
            intrinsic width so truncate can ellipsize instead of pushing
            the dialog wider than the screen. */}
        <div className="mt-4 flex min-w-0 items-center gap-2 rounded-xl border border-border bg-muted/60 px-3 py-2.5">
          <p className="min-w-0 flex-1 truncate text-[12.5px] text-muted-foreground" aria-label="Property link">
            {url || "…"}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={copy}
            className="h-8 shrink-0 rounded-full px-3 text-[12px] font-semibold"
            aria-label="Copy property link"
          >
            {copied ? <Check className="mr-1 h-3.5 w-3.5 text-primary" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>

        {/* Actions */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button
            onClick={() => window.open(waShare, "_blank", "noopener,noreferrer")}
            className="h-11 rounded-full bg-[#22C55E] text-[13.5px] font-semibold text-white hover:bg-[#16A34A]"
            aria-label="Share on WhatsApp"
          >
            <MessageCircle className="mr-2 h-4 w-4" />
            WhatsApp
          </Button>
          {canNativeShare ? (
            <Button
              onClick={nativeShare}
              variant="outline"
              className="h-11 rounded-full text-[13.5px] font-semibold"
              aria-label="Open device share menu"
            >
              <Share2 className="mr-2 h-4 w-4" />
              More apps
            </Button>
          ) : (
            <Button
              onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
              variant="outline"
              className="h-11 rounded-full text-[13.5px] font-semibold"
              aria-label="Open listing in a new tab"
            >
              <ExternalLink className="mr-2 h-4 w-4" />
              Open link
            </Button>
          )}
        </div>

        <p className="mt-3 text-center text-[11px] text-muted-foreground">
          {categoryLabel(property.type)} · Ref {property.reference} · {property.district}
        </p>
      </DialogContent>
    </Dialog>
  );
}
