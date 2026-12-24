"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { PropertyCard } from "@/components/site/property-card";
import { useAppStore } from "@/lib/store";
import { formatPKR, monthlyInstallment, formatDate } from "@/lib/format";
import { categoryLabel, type Property } from "@/lib/types";
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Bath,
  Ruler,
  Car,
  CalendarDays,
  Eye,
  Heart,
  Share2,
  MapPin,
  Building2,
  Star,
  Phone,
  Mail,
  CheckCircle2,
  Calculator,
  Loader2,
  BadgeCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Maximize2,
  Printer,
  Rotate3d,
  FileDown,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { BUSINESS, formatAreaBoth, waLink } from "@/lib/business";
import { TurnstileField, TURNSTILE_ENABLED } from "@/components/site/turnstile";
import { HONEYPOT_FIELD } from "@/lib/anti-spam";
import { ShareDialog } from "@/components/site/share-dialog";
import { Lightbox } from "@/components/site/lightbox";
import { DetailUnlockGate } from "@/components/site/detail-unlock";
import { resolveTourScenes } from "@/lib/tours";
import { trackEvent } from "@/lib/analytics";

/**
 * 360° panorama viewer — three.js is dynamically imported INSIDE the viewer
 * component, so it never reaches the page bundle until a tour is opened.
 * Loaded on demand (ssr:false) when the visitor starts the tour.
 */
const PanoramaViewer = dynamic(
  () => import("@/components/site/panorama-viewer").then((m) => m.PanoramaViewer),
  { ssr: false }
);

export function PropertyDetailView({ id }: { id: string }) {
  const { navigate, setFilters, favorites, toggleFavorite, recordRecent } =
    useAppStore();
  const [property, setProperty] = useState<Property | null>(null);
  const [similar, setSimilar] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [imgIndex, setImgIndex] = useState(0);
  const [notFound, setNotFound] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // Per-listing 3D tour (360°) — opened from the gallery pill or the teaser
  const [tourOpen, setTourOpen] = useState(false);
  const [tourScene, setTourScene] = useState(0);
  const tourSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const load = () => {
      setLoading(true);
      setImgIndex(0);
      setNotFound(false);
      fetch(`/api/properties/${id}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("not found"))))
        .then((d) => {
          setProperty(d.property);
          recordRecent(d.property.id);

          // Real-URL metadata (client-side): the listing's own title,
          // description, canonical and og:url — keeps the head correct for
          // crawlers that render JS and for in-app share actions. When the
          // page was loaded directly at /property/<id>, the server already
          // emitted the same metadata (middleware + generateMetadata).
          try {
            const p: Property = d.property;
            const SITE = "https://www.citylineproperty.com.pk";
            const price =
              p.status === "RENT"
                ? `PKR ${p.price.toLocaleString("en-PK")}/month`
                : formatPKR(p.price);
            const marla = p.area / 225;
            const marlaText =
              Math.abs(marla - Math.round(marla)) < 0.005
                ? String(Math.round(marla))
                : marla.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
            const desc = `${price} · ${p.area.toLocaleString("en-PK")} sqft (${marlaText} Marla) · ${[p.district, p.city].filter(Boolean).join(", ")}`;
            document.title = `${p.title} | City Line Property`;
            const setMeta = (selector: string, attr: string, content: string) => {
              let el = document.querySelector<HTMLMetaElement>(selector);
              if (!el) {
                el = document.createElement("meta");
                const [k, v] = attr.split("=");
                el.setAttribute(k, v);
                document.head.appendChild(el);
              }
              el.setAttribute("content", content);
            };
            setMeta('meta[name="description"]', "name=description", desc);
            setMeta('meta[property="og:title"]', "property=og:title", `${p.title} — ${price}`);
            setMeta('meta[property="og:description"]', "property=og:description", desc);
            setMeta('meta[property="og:url"]', "property=og:url", `${SITE}/property/${p.id}`);
            let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
            if (!canonical) {
              canonical = document.createElement("link");
              canonical.setAttribute("rel", "canonical");
              document.head.appendChild(canonical);
            }
            canonical.setAttribute("href", `${SITE}/property/${p.id}`);
          } catch {
            /* metadata best-effort — never block rendering */
          }

          // similar: wider pool scored by category > area > status > price proximity
          fetch(`/api/properties?limit=24&sort=newest`)
            .then((r) => r.json())
            .then((pd) => {
              const pool: Property[] = (pd.properties ?? []).filter(
                (p: Property) => p.id !== id
              );
              const cur: Property = d.property;
              const mid = (a: number, b: number) => Math.abs(a - b) / Math.max(a, b, 1);
              const scored = pool
                .map((p) => {
                  let s = 0;
                  if (p.type === cur.type) s += 4;
                  if (p.district === cur.district) s += 3;
                  if (p.status === cur.status) s += 2;
                  if (mid(p.price, cur.price) < 0.35) s += 1;
                  if (p.listingState === "AVAILABLE") s += 0.5;
                  return { p, s };
                })
                .sort((a, b) => b.s - a.s || b.p.views - a.p.views);
              setSimilar(scored.map((x) => x.p));
            })
            .catch(() => setSimilar([]));
        })
        .catch(() => setNotFound(true))
        .finally(() => setLoading(false));
    };
    load();
  }, [id, recordRecent]);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <Skeleton className="h-9 w-40 rounded-full" />
        <Skeleton className="mt-6 aspect-[16/9] w-full rounded-3xl" />
        <div className="mt-8 grid gap-8 lg:grid-cols-[1.6fr_1fr]">
          <div className="space-y-4">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-32 w-full" />
          </div>
          <Skeleton className="h-80 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (notFound || !property) {
    return (
      <div className="mx-auto flex max-w-6xl flex-col items-center px-4 py-28 text-center sm:px-6">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
          <Building2 className="h-6 w-6 text-muted-foreground" />
        </span>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">Property not found</h1>
        <p className="mt-2 max-w-sm text-sm text-muted-foreground">
          This listing may have been sold, rented out or removed by the owner.
        </p>
        <Button
          onClick={() => navigate({ name: "properties" })}
          className="brand-gradient mt-6 h-11 rounded-full px-6 text-sm text-white shadow-[0_8px_22px_-8px_rgba(15,118,110,0.65)] hover:opacity-95"
        >
          Browse all properties
        </Button>
      </div>
    );
  }

  const isFav = favorites.includes(property.id);
  const isRent = property.status === "RENT";
  // Every ad carries its own 3D tour — admin-set scenes when present,
  // otherwise a category-appropriate default set (see lib/tours.ts).
  // Cheap pure call (no hooks — this component early-returns above).
  const tourScenes = resolveTourScenes(property.tourScenes, property.type);

  const openTour = () => {
    if (!tourOpen) {
      setTourOpen(true);
      setTourScene(0);
      trackEvent("tour_open", { property: property.id });
      // Wait for the section to expand, then bring the viewer into view.
      window.setTimeout(() => {
        tourSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 120);
    } else {
      tourSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const pickTourScene = (i: number) => {
    setTourScene(i);
    trackEvent("tour_view", { property: property.id, scene: tourScenes[i]?.label });
  };
  const facts = [
    { icon: BedDouble, label: "Bedrooms", value: property.beds > 0 ? String(property.beds) : "—" },
    { icon: Bath, label: "Bathrooms", value: property.baths > 0 ? String(property.baths) : "—" },
    {
      icon: Ruler,
      label: "Area",
      value: formatAreaBoth(property.area),
    },
    { icon: Car, label: "Parking", value: property.parking || "—" },
    { icon: Building2, label: "Type", value: categoryLabel(property.type) },
    { icon: CalendarDays, label: "Year built", value: String(property.yearBuilt) },
    ...(property.status === "SALE" && property.area > 0
      ? [
          {
            icon: Calculator,
            label: "Price / sqft",
            value: formatPKR(Math.round(property.price / property.area)),
          },
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Back */}
      <button
        onClick={() => navigate({ name: "properties" })}
        className="group inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground print:hidden"
      >
        <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
        All properties
      </button>

      {/* Gallery */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="mt-4"
      >
        <div className="relative aspect-[16/9] overflow-hidden rounded-3xl border border-border bg-muted">
          <Image
            key={property.images[imgIndex]}
            src={property.images[imgIndex]}
            alt={`${property.title} — photo ${imgIndex + 1}`}
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 1024px"
            className="cursor-zoom-in object-cover transition-transform duration-500 hover:scale-[1.02]"
            onClick={() => setLightboxOpen(true)}
          />
          {/* prev / next over the main photo */}
          {property.images.length > 1 && (
            <>
              <button
                onClick={() => setImgIndex((i) => (i - 1 + property.images.length) % property.images.length)}
                className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-neutral-700 shadow-sm backdrop-blur transition-all hover:bg-white active:scale-95 print:hidden"
                aria-label="Previous photo"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                onClick={() => setImgIndex((i) => (i + 1) % property.images.length)}
                className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-neutral-700 shadow-sm backdrop-blur transition-all hover:bg-white active:scale-95 print:hidden"
                aria-label="Next photo"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
          <div className="absolute bottom-4 left-4 flex items-center gap-2 print:hidden">
            <span className="rounded-full bg-neutral-900/75 px-2.5 py-1 text-[11.5px] font-semibold tabular-nums text-white backdrop-blur">
              {imgIndex + 1} / {property.images.length}
            </span>
            {tourScenes.length > 0 && (
              <button
                onClick={openTour}
                className="brand-gradient flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold text-white shadow-[0_6px_18px_-6px_rgba(15,118,110,0.7)] transition-all hover:opacity-95 active:scale-95"
                aria-label="Open the 3D virtual tour of this property"
              >
                <Rotate3d className="h-3.5 w-3.5" />
                360° 3D Tour
              </button>
            )}
          </div>
          <button
            onClick={() => setLightboxOpen(true)}
            className="absolute bottom-4 right-4 flex h-10 items-center gap-1.5 rounded-full bg-white/90 px-3.5 text-[12px] font-semibold text-neutral-700 shadow-sm backdrop-blur transition-all hover:bg-white active:scale-95 print:hidden"
            aria-label="Open full-screen gallery"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            View full screen
          </button>
          <span
            className={cn(
              "absolute left-4 top-4 rounded-full px-3.5 py-1.5 text-[12px] font-semibold backdrop-blur",
              isRent
                ? "border border-[#0F766E]/30 bg-white/95 text-[#0B6B5D]"
                : "brand-gradient text-white"
            )}
          >
            {isRent ? "For Rent" : "For Sale"}
          </span>
          <span className="absolute right-4 top-4 flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[12px] font-medium text-neutral-700 backdrop-blur">
            <Eye className="h-3.5 w-3.5" />
            {property.views.toLocaleString()} views
          </span>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-3 print:hidden">
          {property.images.map((img, i) => (
            <button
              key={img + i}
              onClick={() => setImgIndex(i)}
              className={cn(
                "relative aspect-[16/10] overflow-hidden rounded-xl border-2 bg-muted transition-all",
                imgIndex === i
                  ? "border-primary opacity-100 shadow-[0_0_0_3px_rgba(15,118,110,0.18)]"
                  : "border-transparent opacity-70 hover:opacity-100"
              )}
              aria-label={`View photo ${i + 1}`}
              aria-current={imgIndex === i}
            >
              <Image src={img} alt="" fill sizes="25vw" className="object-cover" />
            </button>
          ))}
        </div>
        <Lightbox
          images={property.images}
          index={imgIndex}
          alt={property.title}
          open={lightboxOpen}
          onClose={() => setLightboxOpen(false)}
          onIndexChange={setImgIndex}
        />
      </motion.div>

      {/* ================= 3D VIRTUAL TOUR (per listing) ================= */}
      {tourScenes.length > 0 && (
        <motion.section
          ref={tourSectionRef}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08 }}
          aria-label="3D virtual tour of this property"
          className="mt-6 scroll-mt-24 print:hidden"
        >
          {/* Open: scene chips + interactive viewer · Closed: teaser — the visible "3D tour" option on every ad */}
          {tourOpen ? (
            <div>
              {/* Scene chips — the rooms / angles of THIS listing's tour */}
              <div
                className="flex gap-2 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                role="tablist"
                aria-label="Choose a 360° scene"
              >
                {tourScenes.map((s, i) => {
                  const active = i === tourScene;
                  return (
                    <button
                      key={s.src + i}
                      role="tab"
                      aria-selected={active}
                      onClick={() => pickTourScene(i)}
                      className={cn(
                        "inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-semibold transition-all",
                        active
                          ? "border-transparent bg-primary text-primary-foreground shadow-sm"
                          : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-primary"
                      )}
                    >
                      <Rotate3d className="h-3.5 w-3.5" aria-hidden />
                      {s.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3">
                <PanoramaViewer
                  key={tourScenes[tourScene]?.src}
                  src={tourScenes[tourScene]?.src ?? ""}
                  alt={`360 degree view — ${tourScenes[tourScene]?.label ?? "3D tour"} of ${property.title}, ${property.district}, Lahore`}
                  label={`${tourScenes[tourScene]?.label ?? "360° view"} — ${property.title}`}
                  className="h-[340px] w-full sm:h-[460px] lg:h-[540px]"
                />
              </div>
              <p className="mt-3 text-center text-[13px] text-muted-foreground">
                Drag to look around · pinch or buttons to zoom · full screen supported —
                photoreal 360° of {property.title} ({property.reference}).
              </p>
            </div>
          ) : (
            <button
              onClick={openTour}
              className="group relative block w-full overflow-hidden rounded-3xl border border-border text-left shadow-sm"
              aria-label="Start the 3D virtual tour of this property"
            >
              <div className="relative h-44 w-full sm:h-56">
                <Image
                  src={tourScenes[0].src}
                  alt=""
                  fill
                  sizes="(max-width: 1024px) 100vw, 1024px"
                  className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/85 via-neutral-950/35 to-neutral-950/20" />
                <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-6">
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white backdrop-blur ring-1 ring-white/25">
                    <Rotate3d className="h-3.5 w-3.5" aria-hidden />
                    360° Virtual Tour — a City Line first
                  </span>
                  <p className="mt-2.5 text-lg font-bold text-white sm:text-xl">
                    Walk through this property in 3D
                  </p>
                  <p className="mt-1 max-w-lg text-[13px] leading-relaxed text-white/80">
                    Drag to look all the way around — outside, the plot and every
                    finished room. Nothing else in the market shows you the place
                    like this.
                  </p>
                  <span className="brand-gradient mt-3.5 inline-flex w-fit items-center gap-1.5 rounded-full px-5 py-2.5 text-[13.5px] font-semibold text-white shadow-[0_8px_22px_-8px_rgba(15,118,110,0.65)] transition-all group-hover:opacity-95">
                    <Rotate3d className="h-4 w-4" aria-hidden />
                    Start 3D tour
                  </span>
                </div>
              </div>
            </button>
          )}
        </motion.section>
      )}

      {/* Option A soft gate — asks name+phone once to unlock details (see detail-unlock.tsx) */}
      <DetailUnlockGate property={property}>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1.65fr_1fr]">
        {/* LEFT */}
        <div>
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.05 }}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[12px] font-semibold text-accent-foreground">
                    <BadgeCheck className="h-3.5 w-3.5" />
                    Verified listing
                  </span>
                </div>
                <h1 className="mt-3 text-[21px] font-semibold tracking-tight text-foreground sm:text-3xl">
                  {property.title}
                </h1>
                <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
                  <MapPin className="h-4 w-4" />
                  {property.address}, {property.district}, {property.city}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const nowFav = !isFav;
                    toggleFavorite(property.id);
                    if (nowFav) toast.success("Saved to your shortlist");
                    else toast("Removed from your shortlist");
                  }}
                  className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-full border transition-all",
                    isFav
                      ? "border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10"
                      : "border-border bg-card hover:bg-accent"
                  )}
                  aria-label={isFav ? "Remove from saved" : "Save property"}
                >
                  <span
                    key={String(isFav)}
                    className="inline-flex animate-in zoom-in-95 duration-200"
                  >
                    <Heart
                      className={cn(
                        "h-5 w-5",
                        isFav ? "fill-rose-500 text-rose-500" : "text-muted-foreground"
                      )}
                    />
                  </span>
                </button>
                <button
                  onClick={() => setShareOpen(true)}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
                  aria-label="Share property — QR code, WhatsApp or copy link"
                  title="Share — QR, WhatsApp, copy link"
                >
                  <Share2 className="h-4.5 w-4.5" />
                </button>
                <button
                  onClick={() => {
                    trackEvent("brochure_download", { ref: property.reference });
                    window.open(`/api/properties/${property.id}/brochure`, "_blank", "noopener,noreferrer");
                  }}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
                  aria-label="Download PDF brochure"
                  title="Download PDF brochure"
                >
                  <FileDown className="h-4.5 w-4.5" />
                </button>
                <button
                  onClick={() => window.print()}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
                  aria-label="Print property flyer"
                  title="Print flyer"
                >
                  <Printer className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>

            <p className="mt-5 text-[25px] font-semibold tracking-tight tabular-nums text-foreground sm:text-3xl">
              {formatPKR(property.price, isRent)}
              {isRent && (
                <span className="ml-1 text-sm font-normal text-muted-foreground">
                  monthly
                </span>
              )}
            </p>

            {/* Facts */}
            <div className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-3">
              {facts.map((fact) => (
                <div key={fact.label} className="bg-card px-5 py-4">
                  <fact.icon className="h-4.5 w-4.5 text-muted-foreground" />
                  <p className="mt-2 text-[15px] font-semibold text-foreground">{fact.value}</p>
                  <p className="text-[12px] text-muted-foreground">{fact.label}</p>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Description */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="mt-10"
          >
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              About this property
            </h2>
            <p className="mt-3 text-[15px] leading-[1.8] text-muted-foreground">
              {property.description}
            </p>
            <p className="mt-4 text-[13px] text-muted-foreground">
              Listed {formatDate(property.createdAt)} · Ref{" "}
              <span className="font-semibold tracking-wide text-accent-foreground">
                {property.reference}
              </span>
            </p>
          </motion.section>

          {/* Amenities */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.15 }}
            className="mt-10"
          >
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Amenities & features
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {property.amenities.map((a) => (
                <div
                  key={a}
                  className="flex items-center gap-2.5 rounded-xl border border-border bg-muted/60 px-4 py-3 text-[14px] text-foreground"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                  {a}
                </div>
              ))}
            </div>
          </motion.section>
        </div>

        {/* RIGHT — sticky sidebar */}
        <motion.aside
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12 }}
          className="flex flex-col gap-5 lg:sticky lg:top-24 lg:self-start print:hidden"
        >
          <OfficeCardWithForm property={property} />
          <MortgageCalculator price={property.price} isRent={isRent} />
        </motion.aside>
      </div>
      </DetailUnlockGate>

      {/* Similar */}
      {similar.length > 0 && (
        <section className="mt-16 print:hidden">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-foreground">
                Keep exploring
              </p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                More in {property.district} &amp; nearby
              </h2>
            </div>
            <button
              onClick={() => {
                setFilters({ search: property.district, type: property.type });
                navigate({ name: "properties" });
              }}
              className="group inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-accent/70 px-4 py-2 text-[12.5px] font-semibold text-accent-foreground transition-all hover:border-primary/50 hover:bg-accent"
            >
              Browse {categoryLabel(property.type)} in {property.district}
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {similar.slice(0, 3).map((p, i) => (
              <PropertyCard key={p.id} property={p} index={i} />
            ))}
          </div>
        </section>
      )}

      {/* Share popup — QR code + WhatsApp + copy link */}
      {property && (
        <ShareDialog property={property} open={shareOpen} onOpenChange={setShareOpen} />
      )}
    </div>
  );
}

/* ---------------- Office card + inquiry form ---------------- */

function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
    </svg>
  );
}

function OfficeCardWithForm({ property }: { property: Property }) {
  const [open, setOpen] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState(
    `Hi, I'd like to arrange a viewing for "${property.title}".`
  );
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  /* Anti-spam: honeypot + fill-time + Turnstile token. */
  const [hp, setHp] = useState("");
  const [tsToken, setTsToken] = useState<string | null>(null);
  const mountedAt = useRef(Date.now());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (TURNSTILE_ENABLED && !tsToken) {
      toast.error("Please wait a moment for the verification box, then try again.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone,
          message,
          kind: "VIEWING",
          propertyId: property.id,
          [HONEYPOT_FIELD]: hp,
          elapsed: Date.now() - mountedAt.current,
          turnstileToken: tsToken ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send");
      setSent(true);
      toast.success("Request sent!", {
        description: "The City Line Property team will reach out within a few hours.",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      {/* Office identity */}
      <div className="flex items-center gap-4 border-b border-border bg-muted/50 p-5">
        <span className="brand-gradient flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white">
          CL
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-foreground">
            {BUSINESS.name}
          </p>
          <p className="truncate text-[12.5px] font-medium text-accent-foreground">
            {BUSINESS.commissionLine} · direct dealing
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground">
          <BadgeCheck className="mr-1 h-3.5 w-3.5" />
          Office
        </span>
      </div>

      <div className="p-5">
        <div className="grid grid-cols-1 gap-2">
          <a
            href={`tel:${BUSINESS.telPrimary}`}
            className="flex h-10 items-center justify-center gap-2 rounded-full border border-border text-[13.5px] font-medium text-foreground transition-colors hover:bg-accent"
          >
            <Phone className="h-3.5 w-3.5" />
            {BUSINESS.phonePrimary}
          </a>
          <a
            href={`tel:${BUSINESS.telSecondary}`}
            className="flex h-10 items-center justify-center gap-2 rounded-full border border-border text-[13.5px] font-medium text-foreground transition-colors hover:bg-accent"
          >
            <Phone className="h-3.5 w-3.5" />
            {BUSINESS.phoneSecondary}
          </a>
          <a
            href={waLink(
              `Hi City Line Property! I'm interested in "${property.title}" (${property.reference}, ${formatPKR(property.price)}). Please share details.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-11 items-center justify-center gap-2 rounded-full bg-[#22C55E] text-[13.5px] font-semibold text-white shadow-[0_6px_18px_-6px_rgba(34,197,94,0.55)] transition-all hover:bg-[#16A34A]"
            aria-label="Enquire about this property on WhatsApp"
          >
            <WhatsAppGlyph className="h-4 w-4" />
            Enquire on WhatsApp
          </a>
        </div>

        <Separator className="my-5" />

        <button
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center justify-between text-[15px] font-semibold text-foreground"
        >
          Request a viewing
          <ChevronDown
            className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")}
          />
        </button>

        {open && (
          sent ? (
            <div className="mt-4 rounded-xl border border-primary/30 bg-accent/60 p-5 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-primary" />
              <p className="mt-2 text-sm font-semibold text-accent-foreground">Viewing requested</p>
              <p className="mt-1 text-[13px] leading-relaxed text-accent-foreground">
                We&rsquo;ve received your request — the team will call you within a few
                working hours ({BUSINESS.hours}).
              </p>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-4 space-y-3">
              {/* Honeypot — invisible to humans, catnip for bot autofillers. */}
              <input
                type="text"
                value={hp}
                onChange={(e) => setHp(e.target.value)}
                name="company_website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="pointer-events-none absolute left-[-9999px] h-0 w-0 opacity-0"
              />
              <div className="space-y-1.5">
                <Label htmlFor="inq-name" className="text-[13px] text-muted-foreground">
                  Full name
                </Label>
                <Input
                  id="inq-name"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ali Hassan"
                  className="h-10 rounded-xl border-border bg-muted text-sm focus-visible:ring-ring/30"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="inq-email" className="text-[13px] text-muted-foreground">
                    Email
                  </Label>
                  <Input
                    id="inq-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="h-10 rounded-xl border-border bg-muted text-sm focus-visible:ring-ring/30"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="inq-phone" className="text-[13px] text-muted-foreground">
                    Phone
                  </Label>
                  <Input
                    id="inq-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="03xx …"
                    className="h-10 rounded-xl border-border bg-muted text-sm focus-visible:ring-ring/30"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inq-msg" className="text-[13px] text-muted-foreground">
                  Message
                </Label>
                <Textarea
                  id="inq-msg"
                  required
                  minLength={5}
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="resize-none rounded-xl border-border bg-muted text-sm focus-visible:ring-ring/30"
                />
              </div>
              <TurnstileField onTokenChange={setTsToken} className="flex justify-center" />
              <Button
                type="submit"
                disabled={sending}
                className="brand-gradient h-11 w-full rounded-full text-sm font-medium hover:opacity-95"
              >
                {sending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Sending…
                  </>
                ) : (
                  "Send request"
                )}
              </Button>
              <p className="text-center text-[11.5px] text-muted-foreground">
                No spam. Your details go straight to our office — nothing else.
              </p>
            </form>
          )
        )}
      </div>
    </div>
  );
}

/* ---------------- Mortgage calculator ---------------- */
function MortgageCalculator({ price, isRent }: { price: number; isRent: boolean }) {
  const [downPct, setDownPct] = useState(30);
  const [years, setYears] = useState(20);
  const [rate, setRate] = useState(18);

  if (isRent) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-2.5">
          <span className="brand-gradient flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-[0_6px_16px_-6px_rgba(15,118,110,0.6)]">
            <Calculator className="h-4 w-4" />
          </span>
          <h3 className="text-[15px] font-semibold text-foreground">Annual rent outlook</h3>
        </div>
        <div className="mt-5 space-y-2.5 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <span>Monthly rent</span>
            <span className="font-semibold text-foreground">{formatPKR(price, true)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Per year (×12)</span>
            <span className="font-semibold text-foreground">{formatPKR(price * 12)}</span>
          </div>
          <div className="flex justify-between border-t border-border pt-2.5 text-muted-foreground">
            <span>Typical advance (3 mo)</span>
            <span className="font-semibold text-foreground">{formatPKR(price * 3)}</span>
          </div>
        </div>
      </div>
    );
  }

  const monthly = monthlyInstallment(price, downPct, years, rate);

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
      <div className="flex items-center gap-2.5">
        <span className="brand-gradient flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-[0_6px_16px_-6px_rgba(15,118,110,0.6)]">
          <Calculator className="h-4 w-4" />
        </span>
        <h3 className="text-[15px] font-semibold text-foreground">Instalment estimator</h3>
      </div>
      <div className="mt-5 space-y-5">
        <div>
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-medium text-muted-foreground">Down payment</span>
            <span className="font-semibold text-foreground">
              {downPct}% · {formatPKR((price * downPct) / 100)}
            </span>
          </div>
          <input
            type="range"
            min={10}
            max={90}
            step={5}
            value={downPct}
            onChange={(e) => setDownPct(Number(e.target.value))}
            className="mt-2 w-full accent-primary"
            aria-label="Down payment percentage"
          />
        </div>
        <div>
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-medium text-muted-foreground">Loan term</span>
            <span className="font-semibold text-foreground">{years} years</span>
          </div>
          <input
            type="range"
            min={5}
            max={30}
            step={5}
            value={years}
            onChange={(e) => setYears(Number(e.target.value))}
            className="mt-2 w-full accent-primary"
            aria-label="Loan term in years"
          />
        </div>
        <div>
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-medium text-muted-foreground">Interest rate</span>
            <span className="font-semibold text-foreground">{rate}% / year</span>
          </div>
          <input
            type="range"
            min={8}
            max={24}
            step={0.5}
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            className="mt-2 w-full accent-primary"
            aria-label="Annual interest rate"
          />
        </div>
        <div className="rounded-xl bg-[linear-gradient(135deg,#0F766E_0%,#0B5B54_100%)] p-4 text-white">
          <p className="text-[12px] text-white/70">Estimated monthly instalment</p>
          <p className="mt-1 text-xl font-semibold tracking-tight">
            {formatPKR(monthly, true)}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-white/60">
            Indicative only — actual bank terms vary.
          </p>
        </div>
      </div>
    </div>
  );
}
