"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { motion, useInView, useMotionValue, useScroll, useSpring, useTransform, type Variants } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PropertyCard, PropertyCardSkeleton } from "@/components/site/property-card";
import { AnimatedNumber } from "@/components/site/animated-number";
import { Monogram } from "@/components/site/logo";
import RealMap, { type MapMarker } from "@/components/site/real-map";
import { RequirementForm } from "@/components/site/requirement-form";
import { PriceListLead } from "@/components/site/price-list-lead";
import { PanoramaViewer } from "@/components/site/panorama-viewer";
import { useAppStore } from "@/lib/store";
import { AREAS, AREA_COORDS, BUSINESS, MARLA_SQFT, OFFICE_COORD, waLink, type SizeUnit } from "@/lib/business";
import { trackWhatsAppClick } from "@/lib/analytics";
import { formatPKR } from "@/lib/format";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { areaSlug, areaBySlug } from "@/lib/areas";
import {
  CATEGORIES,
  PLOT_CATEGORY_SLUGS,
  type CategoryDef,
  type PlatformStats,
  type Property,
} from "@/lib/types";
import {
  Search,
  MapPin,
  BadgePercent,
  Handshake,
  FileCheck2,
  MessageSquareText,
  ClipboardList,
  Scale,
  KeyRound,
  ChevronDown,
  Star,
  Quote,
  Check,
  Clock,
  Phone,
  MessageCircle,
  LandPlot,
  Store,
  Home as HomeIcon,
  Building2,
  Warehouse,
  BedDouble,
  Sparkles,
  ArrowRight,
  Pencil,
  Rotate3d,
  type LucideIcon,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Animation primitives — frame-by-frame stagger everywhere            */
/* ------------------------------------------------------------------ */

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", bounce: 0.25, duration: 0.6 },
  },
};

const pop: Variants = {
  hidden: { opacity: 0, scale: 0.9 },
  show: {
    opacity: 1,
    scale: 1,
    transition: { type: "spring", bounce: 0.35, duration: 0.6 },
  },
};

const viewportOnce = { once: true, margin: "-80px" } as const;

/** Hero H1 — each word rises in with a slight rotate (keyframe feel). */
const heroWord: Variants = {
  hidden: { opacity: 0, y: 28, rotate: 4 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    rotate: 0,
    transition: { delay: 0.18 + i * 0.09, type: "spring", bounce: 0.35, duration: 0.7 },
  }),
};

/** Subtle 3D tilt wrapper for the Why-us cards. */
function TiltCard({ children, className }: { children: React.ReactNode; className?: string }) {
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const srx = useSpring(rx, { stiffness: 220, damping: 18 });
  const sry = useSpring(ry, { stiffness: 220, damping: 18 });
  return (
    <div style={{ perspective: 900 }} className="h-full">
      <motion.div
        style={{ rotateX: srx, rotateY: sry, transformStyle: "preserve-3d" }}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = (e.clientX - rect.left) / rect.width - 0.5;
          const py = (e.clientY - rect.top) / rect.height - 0.5;
          ry.set(px * 7);
          rx.set(-py * 7);
        }}
        onMouseLeave={() => {
          rx.set(0);
          ry.set(0);
        }}
        className={className}
      >
        {children}
      </motion.div>
    </div>
  );
}

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  LandPlot,
  Store,
  Home: HomeIcon,
  Building2,
  Warehouse,
  BedDouble,
  KeyRound,
};

const WHY_US = [
  {
    icon: BadgePercent,
    title: "Only 1% commission",
    text: "Half of what most offices charge — confirmed in writing before we start, never a rupee more.",
  },
  {
    icon: Handshake,
    title: "Direct dealing",
    text: "You sit with the owner and negotiate face to face. We facilitate — we never stand in the middle.",
  },
  {
    icon: FileCheck2,
    title: "No hidden margin",
    text: "The price on the file is the owner's price. Our fee is the 1%. That is the whole business model.",
  },
  {
    icon: MapPin,
    title: "Office in Phase 1",
    text: "151-C, Etihad Town Phase 1 — walk in any day, Mon–Sun 10 to 8. A real office, with real people.",
  },
];

const PROCESS_STEPS = [
  {
    icon: MessageSquareText,
    title: "Tell us your requirement",
    text: "Call, WhatsApp or walk into the office — tell us the area, category and budget you have in mind.",
  },
  {
    icon: ClipboardList,
    title: "We shortlist & you visit",
    text: "We match genuine, verified files to your brief and take you on site visits — usually within 48 hours.",
  },
  {
    icon: Scale,
    title: "Negotiation & agreement",
    text: "We sit with both sides and close a fair price — token, bayana and agreement, all done properly.",
  },
  {
    icon: KeyRound,
    title: "Transfer & keys",
    text: "Society transfer and documentation handled end to end — you get the keys, we've earned our 1%.",
  },
];

/* The two flagship phases showcased on the home page (Phase 3/4 intentionally excluded). */
const EXPLORE_AREAS = ["etihad-town-phase-1", "etihad-town-phase-2"]
  .map((s) => areaBySlug(s))
  .filter((a): a is NonNullable<typeof a> => Boolean(a));

const HERO_BUDGETS = [
  { value: "0", label: "Any budget" },
  { value: "5000000", label: "50 Lakh" },
  { value: "10000000", label: "1 Crore" },
  { value: "20000000", label: "2 Crore" },
  { value: "30000000", label: "3 Crore" },
  { value: "50000000", label: "5 Crore" },
  { value: "100000000", label: "10 Crore" },
];

/* Hero purpose filter — Buy / Rent only (drives the status filter on the
   listings page; rent switches the budget scale to monthly figures). */
type HeroPurpose = "SALE" | "RENT";

const PURPOSE_TABS: { value: HeroPurpose; label: string; icon: LucideIcon }[] = [
  { value: "SALE", label: "Buy", icon: HomeIcon },
  { value: "RENT", label: "Rent", icon: KeyRound },
];

/* Monthly rent scale for the hero budget dropdown (Etihad Town rentals). */
const HERO_RENT_BUDGETS = [
  { value: "0", label: "Any budget" }, // rent scale — value "0" = no cap
  { value: "25000", label: "25,000 / mo" },
  { value: "50000", label: "50,000 / mo" },
  { value: "75000", label: "75,000 / mo" },
  { value: "100000", label: "1 Lakh / mo" },
  { value: "150000", label: "1.5 Lakh / mo" },
  { value: "250000", label: "2.5 Lakh / mo" },
  { value: "500000", label: "5 Lakh / mo" },
];

const FOUNDED_YEAR = 2017;

export function HomeView() {
  const { navigate, setFilters } = useAppStore();

  /* ---------- data (derived-loading fetch pattern) ---------- */
  const [featured, setFeatured] = useState<Property[]>([]);
  const [latest, setLatest] = useState<Property[]>([]);
  const [featuredLoaded, setFeaturedLoaded] = useState(false);
  const [latestLoaded, setLatestLoaded] = useState(false);
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [cats, setCats] = useState<CategoryDef[]>(CATEGORIES);
  const [typeCounts, setTypeCounts] = useState<Record<string, number>>({});
  const [areaCounts, setAreaCounts] = useState<Record<string, number>>({});

  /* 3D tours teaser — the viewer (and the three.js chunk) only loads when
     the section scrolls near the viewport. */
  const toursGateRef = useRef<HTMLDivElement>(null);
  const toursInView = useInView(toursGateRef, { once: true, margin: "400px" });

  useEffect(() => {
    fetch("/api/properties?featured=true&limit=6")
      .then((r) => r.json())
      .then((d) => setFeatured(d.properties ?? []))
      .catch(() => setFeatured([]))
      .finally(() => setFeaturedLoaded(true));

    fetch("/api/properties?sort=newest&limit=12")
      .then((r) => r.json())
      .then((d) => {
        const all = (d.properties ?? []) as Property[];
        // keep the two rails distinct: latest = newest non-featured listings
        setLatest(all.filter((p) => !p.featured).slice(0, 6));
      })
      .catch(() => setLatest([]))
      .finally(() => setLatestLoaded(true));

    fetch("/api/stats")
      .then((r) => r.json())
      .then((d) => setStats(d.stats))
      .catch(() => setStats(null));

    fetch("/api/categories")
      .then((r) => r.json())
      .then((d) => {
        const list: CategoryDef[] = d.categories ?? [];
        setCats(list.length ? list : CATEGORIES);
      })
      .catch(() => setCats(CATEGORIES));

    fetch("/api/properties?limit=300")
      .then((r) => r.json())
      .then((d) => {
        const byType: Record<string, number> = {};
        const byArea: Record<string, number> = {};
        for (const p of (d.properties ?? []) as Property[]) {
          byType[p.type] = (byType[p.type] ?? 0) + 1;
          if (p.district) byArea[p.district] = (byArea[p.district] ?? 0) + 1;
        }
        setTypeCounts(byType);
        setAreaCounts(byArea);
      })
      .catch(() => {
        setTypeCounts({});
        setAreaCounts({});
      });
  }, []);

  /* ---------- hero search ---------- */
  const [heroType, setHeroType] = useState("ALL");
  const [heroPurpose, setHeroPurpose] = useState<HeroPurpose>("SALE");
  /* Size filter — manual number + unit (sqft / Marla), stored in the listing
     filters as a minimum area in sqft. */
  const [heroSize, setHeroSize] = useState("");
  const [heroSizeUnit, setHeroSizeUnit] = useState<SizeUnit>("marla");
  /* Area — written directly in the box (manual), the chevron opens the preset
     list as a shortcut. The typed text doubles as the keyword filter. */
  const [heroAreaText, setHeroAreaText] = useState("");
  /* Budget — inline "0 to Any" range, both sides typeable in PKR; the chevron
     keeps the preset caps as one-tap shortcuts. */
  const [heroBudgetMin, setHeroBudgetMin] = useState("");
  const [heroBudgetMax, setHeroBudgetMax] = useState("");
  const [areaOpen, setAreaOpen] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const areaBoxRef = useRef<HTMLDivElement>(null);
  const budgetBoxRef = useRef<HTMLDivElement>(null);
  const maxBudgetRef = useRef<HTMLInputElement>(null);

  const heroMinArea = (): number | null => {
    const n = Number(heroSize);
    if (heroSize.trim() === "" || Number.isNaN(n) || n <= 0) return null;
    return heroSizeUnit === "marla" ? n * MARLA_SQFT : n;
  };

  /* Switching unit converts the typed number so the size meaning stays true. */
  const switchHeroSizeUnit = (next: SizeUnit) => {
    const n = Number(heroSize);
    if (heroSize.trim() !== "" && !Number.isNaN(n) && n > 0) {
      const sqft = heroSizeUnit === "marla" ? n * MARLA_SQFT : n;
      setHeroSize(String(next === "marla" ? +(sqft / MARLA_SQFT).toFixed(2) : Math.round(sqft)));
    }
    setHeroSizeUnit(next);
  };

  /* Budget scales differ between sale (one-off) and rent (per month) — the
     typed range is cleared when the purpose switches. */
  const switchHeroPurpose = (next: HeroPurpose) => {
    setHeroPurpose(next);
    // Rent (monthly) and buy (one-off) live on different PKR scales — clear the
    // typed range so a sale budget never leaks into a rent search.
    setHeroBudgetMin("");
    setHeroBudgetMax("");
    // Plots can't be rented — drop a selected plot category when switching to Rent
    if (next === "RENT" && PLOT_CATEGORY_SLUGS.has(heroType)) setHeroType("ALL");
  };

  const heroBudgets = heroPurpose === "RENT" ? HERO_RENT_BUDGETS : HERO_BUDGETS;

  /* Close the chevron dropdowns on outside click or Escape. */
  useEffect(() => {
    if (!areaOpen && !budgetOpen) return;
    const onDown = (e: Event) => {
      const t = e.target as Node;
      if (areaOpen && areaBoxRef.current && !areaBoxRef.current.contains(t)) setAreaOpen(false);
      if (budgetOpen && budgetBoxRef.current && !budgetBoxRef.current.contains(t)) setBudgetOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAreaOpen(false);
        setBudgetOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [areaOpen, budgetOpen]);

  const heroSearch = () => {
    const num = (v: string) => {
      const n = Number(v);
      return v.trim() !== "" && Number.isFinite(n) && n > 0 ? n : null;
    };
    setFilters({
      search: heroAreaText.trim(),
      type: heroType,
      status: heroPurpose,
      beds: 0,
      minPrice: num(heroBudgetMin),
      maxPrice: num(heroBudgetMax),
      minArea: heroMinArea(),
      sort: "newest",
    });
    navigate({ name: "properties" });
  };

  const browseType = (slug: string) => {
    setFilters({ type: slug, search: "", status: "ALL", beds: 0, minPrice: null, maxPrice: null, minArea: null, sort: "newest" });
    navigate({ name: "properties" });
  };

  const exploreArea = (area: string) => {
    setFilters({ search: area, type: "ALL", status: "ALL", beds: 0, minPrice: null, maxPrice: null, minArea: null, sort: "newest" });
    navigate({ name: "properties" });
  };

  /* ---------- hero parallax ---------- */
  const heroRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ["start start", "end start"] });
  const parY = useTransform(scrollYProgress, [0, 1], [0, 90]);

  const years = new Date().getFullYear() - FOUNDED_YEAR;

  return (
    <div className="flex flex-col bg-background">
      {/* ================= HERO ================= */}
      <section
        ref={heroRef}
        className="bg-mesh relative overflow-hidden"
        aria-label="City Line Property — your key to the city"
      >

        <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-9 sm:px-6 sm:pb-14 sm:pt-16">
          <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
            {/* Left — copy + search */}
            <div>
              <motion.span
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-card/80 px-3.5 py-1.5 text-[12px] font-semibold text-accent-foreground shadow-sm backdrop-blur"
              >
                <MapPin className="h-3.5 w-3.5" />
                Real Estate Office · Etihad Town, Lahore
              </motion.span>

              <h1 className="mt-5 text-[31px] font-bold leading-[1.06] tracking-tight text-foreground sm:text-6xl">
                <span className="sr-only">
                  City Line Property — real estate agency in Etihad Town, Lahore. Buy, sell and
                  rent property with only 1% commission.
                </span>
                {["Your", "Key", "to", "the", "City."].map((w, i) => (
                  <motion.span
                    key={i}
                    custom={i}
                    variants={heroWord}
                    initial="hidden"
                    animate="show"
                    className={
                      i >= 1
                        ? "text-gradient-animated mr-[0.22em] inline-block"
                        : "mr-[0.22em] inline-block"
                    }
                    aria-hidden
                  >
                    {w}
                  </motion.span>
                ))}
              </h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.55, duration: 0.55, ease: "easeOut" }}
                className="mt-4 max-w-xl text-[13.5px] leading-relaxed text-muted-foreground sm:mt-5 sm:text-base"
              >
                <span className="font-semibold text-accent-foreground">Only 1% commission.</span>{" "}
                Direct dealing — no hidden margin, no middlemen. Buy, sell or rent
                across Etihad Town&rsquo;s five societies with the office that calls it home.
              </motion.p>

              {/* Search card */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.75, duration: 0.55, ease: "easeOut" }}
                className="gradient-border-glass mt-8 rounded-3xl p-3 shadow-[0_24px_60px_-30px_rgba(15,23,42,0.35)]"
              >
                {/* Purpose — Buy / Rent */}
                <div
                  className="mb-2 grid grid-cols-2 gap-1 rounded-2xl bg-muted/70 p-1"
                  role="group"
                  aria-label="Purpose — buy or rent"
                >
                  {PURPOSE_TABS.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => switchHeroPurpose(t.value)}
                      className={cn(
                        "flex h-9 items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold transition-all",
                        heroPurpose === t.value
                          ? "brand-gradient text-white shadow-[0_6px_16px_-8px_rgba(15,118,110,0.9)]"
                          : "text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                      )}
                      aria-pressed={heroPurpose === t.value}
                    >
                      <t.icon className="h-3.5 w-3.5" aria-hidden />
                      {t.label}
                    </button>
                  ))}
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <Select value={heroType} onValueChange={setHeroType}>
                    <SelectTrigger className="h-11 w-full rounded-2xl border-border bg-card text-[13px] font-medium focus:ring-0" aria-label="Category">
                      {heroType === "ALL" ? <span>Category</span> : <SelectValue placeholder="Category" />}
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All categories</SelectItem>
                      {cats
                        .filter(
                          (c) =>
                            c.slug !== "for-rent" && // rentals are picked via the Rent purpose switch
                            (heroPurpose === "SALE" || !PLOT_CATEGORY_SLUGS.has(c.slug)) // plots can't be rented
                        )
                        .map((c) => (
                          <SelectItem key={c.slug} value={c.slug}>
                            {c.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  {/* Size — manual number + sqft / Marla unit (minimum area) */}
                  <div
                    className="flex h-11 items-center rounded-2xl border border-border bg-card pr-1"
                    aria-label="Minimum size"
                  >
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={heroSize}
                      onChange={(e) => setHeroSize(e.target.value)}
                      placeholder="Size"
                      aria-label="Minimum size — enter a number"
                      className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-3.5 text-[13px] font-medium focus-visible:ring-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <Select value={heroSizeUnit} onValueChange={(v) => switchHeroSizeUnit(v as SizeUnit)}>
                      <SelectTrigger
                        className="h-9 w-[84px] shrink-0 rounded-xl border-0 bg-muted/70 px-2 text-[12px] font-medium focus:ring-0"
                        aria-label="Size unit"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sqft">sqft</SelectItem>
                        <SelectItem value="marla">Marla</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {/* Area — write it here, or open the chevron for the preset list */}
                  <div ref={areaBoxRef} className="relative">
                    <Input
                      value={heroAreaText}
                      onChange={(e) => setHeroAreaText(e.target.value)}
                      onFocus={() => setAreaOpen(true)}
                      placeholder="Area"
                      aria-label="Area — write it, or pick from the list"
                      autoComplete="off"
                      className="h-11 w-full rounded-2xl border-border bg-card pr-10 text-[13px] font-medium focus-visible:ring-ring/40"
                    />
                    <button
                      type="button"
                      onClick={() => setAreaOpen((o) => !o)}
                      aria-expanded={areaOpen}
                      aria-label="Pick an area from the list"
                      className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <ChevronDown className={cn("h-4 w-4 transition-transform", areaOpen && "rotate-180")} aria-hidden />
                    </button>
                    {areaOpen && (
                      <div
                        role="listbox"
                        aria-label="Preset areas"
                        className="absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-60 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-xl"
                      >
                        <button
                          type="button"
                          role="option"
                          aria-selected={heroAreaText === ""}
                          onClick={() => {
                            setHeroAreaText("");
                            setAreaOpen(false);
                          }}
                          className="flex w-full items-center rounded-lg px-3 py-2 text-left text-[13px] font-medium hover:bg-muted"
                        >
                          All areas
                        </button>
                        {AREAS.filter((a) => a.toLowerCase().includes(heroAreaText.trim().toLowerCase())).map((a) => (
                          <button
                            key={a}
                            type="button"
                            role="option"
                            aria-selected={heroAreaText === a}
                            onClick={() => {
                              setHeroAreaText(a);
                              setAreaOpen(false);
                            }}
                            className="flex w-full items-center rounded-lg px-3 py-2 text-left text-[13px] font-medium hover:bg-muted"
                          >
                            {a}
                          </button>
                        ))}
                        {heroAreaText.trim() !== "" &&
                          !AREAS.some((a) => a.toLowerCase().includes(heroAreaText.trim().toLowerCase())) && (
                            <p className="px-3 py-2 text-[12px] text-muted-foreground">
                              Press Search to look in “{heroAreaText.trim()}”
                            </p>
                          )}
                      </div>
                    )}
                  </div>
                </div>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  {/* Budget — "0 to Any" inline range, both sides typeable in PKR.
                      The "Any" (max) side doubles as a permanent dropdown button:
                      tap it to open the preset amounts, or just type a custom one. */}
                  <div ref={budgetBoxRef} className="relative w-full sm:w-auto sm:flex-1">
                    <div
                      className="flex h-11 items-center rounded-2xl border border-border bg-card pl-3.5 pr-2"
                      aria-label={heroPurpose === "RENT" ? "Monthly rent budget range in PKR" : "Budget range in PKR"}
                    >
                      <span className="shrink-0 text-[11px] font-bold uppercase tracking-wide text-muted-foreground" aria-hidden>
                        PKR
                      </span>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={heroBudgetMin}
                        onChange={(e) => setHeroBudgetMin(e.target.value)}
                        placeholder="0"
                        aria-label="Minimum budget in PKR"
                        autoComplete="off"
                        className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-1.5 text-center text-[13px] font-medium focus-visible:ring-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                      <span className="shrink-0 text-[12px] text-muted-foreground" aria-hidden>
                        to
                      </span>
                      <div className="relative flex min-w-0 flex-1 items-center">
                        <Input
                          ref={maxBudgetRef}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={heroBudgetMax}
                          onChange={(e) => {
                            setBudgetOpen(false); // typing a custom amount — keep the list out of the way
                            setHeroBudgetMax(e.target.value);
                          }}
                          onFocus={() => setBudgetOpen(true)}
                          onClick={() => setBudgetOpen(true)}
                          placeholder="Any"
                          aria-label="Maximum budget in PKR — tap for preset options or type your own"
                          aria-haspopup="listbox"
                          aria-expanded={budgetOpen}
                          autoComplete="off"
                          className="h-full w-full min-w-0 rounded-none border-0 bg-transparent px-1.5 pr-5 text-center text-[13px] font-medium focus-visible:ring-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <ChevronDown
                          className={cn(
                            "pointer-events-none absolute right-0 h-4 w-4 text-muted-foreground transition-transform",
                            budgetOpen && "rotate-180"
                          )}
                          aria-hidden
                        />
                      </div>
                    </div>
                    {(Number(heroBudgetMin) > 0 || Number(heroBudgetMax) > 0) && (
                      <p className="mt-1.5 pl-1 text-[11.5px] font-medium text-muted-foreground" aria-live="polite">
                        {Number(heroBudgetMin) > 0 && Number(heroBudgetMax) > 0
                          ? `≈ ${formatPKR(Number(heroBudgetMin), heroPurpose === "RENT")} – ${formatPKR(Number(heroBudgetMax), heroPurpose === "RENT")}${heroPurpose === "RENT" ? " / month" : ""}`
                          : Number(heroBudgetMin) > 0
                            ? `≈ From ${formatPKR(Number(heroBudgetMin), heroPurpose === "RENT")}`
                            : `≈ Up to ${formatPKR(Number(heroBudgetMax), heroPurpose === "RENT")}${heroPurpose === "RENT" ? " per month" : " maximum"}`}
                      </p>
                    )}
                    {budgetOpen && (
                      <div
                        role="listbox"
                        aria-label="Preset budgets"
                        className="absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-60 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-xl"
                      >
                        <button
                          type="button"
                          role="option"
                          aria-selected={heroBudgetMin === "" && heroBudgetMax === ""}
                          onClick={() => {
                            setHeroBudgetMin("");
                            setHeroBudgetMax("");
                            setBudgetOpen(false);
                          }}
                          className="flex w-full items-center rounded-lg px-3 py-2 text-left text-[13px] font-medium hover:bg-muted"
                        >
                          Any budget
                        </button>
                        {/* Manual — same pattern as the Marla / sqft picker: pick
                            this to write any exact amount by hand */}
                        <button
                          type="button"
                          role="option"
                          aria-selected={false}
                          onClick={() => {
                            setBudgetOpen(false);
                            maxBudgetRef.current?.focus();
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-semibold text-primary hover:bg-muted"
                        >
                          <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          Write amount manually
                        </button>
                        {heroBudgets
                          .filter((b) => b.value !== "0")
                          .map((b) => (
                            <button
                              key={b.value}
                              type="button"
                              role="option"
                              aria-selected={heroBudgetMin === "" && heroBudgetMax === b.value}
                              onClick={() => {
                                setHeroBudgetMin("");
                                setHeroBudgetMax(b.value);
                                setBudgetOpen(false);
                              }}
                              className="flex w-full items-center rounded-lg px-3 py-2 text-left text-[13px] font-medium hover:bg-muted"
                            >
                              <span className="truncate">{b.label}</span>
                              {heroPurpose === "SALE" && (
                                <span className="ml-auto shrink-0 pl-3 text-[11px] font-medium tabular-nums text-muted-foreground">
                                  {Number(b.value).toLocaleString("en-US")}
                                </span>
                              )}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                  <Button
                    onClick={heroSearch}
                    className="sheen h-11 w-full rounded-2xl brand-gradient px-6 text-sm font-semibold text-white shadow-[0_8px_22px_-8px_rgba(15,118,110,0.7)] hover:opacity-95 sm:w-auto"
                    aria-label="Search listings"
                  >
                    <Search className="mr-1.5 h-4 w-4" />
                    Search
                  </Button>
                </div>
              </motion.div>

              {/* Trust row */}
              <div className="gradient-hairline mt-7 w-full max-w-md" aria-hidden />
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1.05, duration: 0.6 }}
                className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2.5 text-[12.5px] font-medium text-muted-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-primary" />
                  <AnimatedNumber value={stats?.properties ?? null} className="font-semibold tabular-nums text-foreground" />
                  live listings
                </span>
                <span aria-hidden className="h-3 w-px bg-border" />
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-primary" />
                  <span className="font-semibold tabular-nums text-foreground">{AREAS.length}</span>
                  areas covered
                </span>
                <span aria-hidden className="h-3 w-px bg-border" />
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  <span className="font-semibold tabular-nums text-foreground">{years}+</span>
                  years in Etihad Town
                </span>
                <span
                  className="inline-flex items-center rounded-full bg-accent px-3 py-1 text-[11.5px] font-bold uppercase tracking-wide text-accent-foreground ring-1 ring-ring/20"
                >
                  Only 1% commission
                </span>
              </motion.div>
            </div>

            {/* Right — parallax hero card */}
            <motion.div
              initial={{ opacity: 0, y: 32, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: 0.45, duration: 0.7, ease: "easeOut" }}
              className="relative"
            >
              <motion.div style={{ y: parY }} className="relative">
                <div className="relative aspect-[4/3.2] overflow-hidden rounded-[2rem] border border-border shadow-[0_40px_90px_-30px_rgba(15,23,42,0.35)]">
                  <motion.div
                    className="absolute inset-0"
                    initial={{ scale: 1.12 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 3.2, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <Image
                      src="/images/hero-office.jpg"
                      alt="City Line Property head office at night — 151-C Etihad Town Phase 1, Lahore"
                      fill
                      priority
                      sizes="(max-width: 1024px) 100vw, 520px"
                      className="object-cover"
                    />
                  </motion.div>
                  <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
                  {/* floating commission chip */}
                  <span className="glass-chip absolute left-4 top-4 inline-flex animate-float items-center gap-1.5 rounded-full border border-white/60 px-3.5 py-1.5 text-[11.5px] font-bold uppercase tracking-wide text-accent-foreground shadow-lg">
                    <BadgePercent className="h-3.5 w-3.5" />
                    Only 1% commission
                  </span>
                  {/* floating office card */}
                  <div className="absolute bottom-4 left-4 animate-float [animation-delay:1.2s]">
                    <motion.button
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 1.15, duration: 0.5 }}
                      whileHover={{ scale: 1.03 }}
                      onClick={() => navigate({ name: "contact" })}
                      className="glass-chip flex items-center gap-3 rounded-2xl border border-white/60 p-3 pr-5 text-left shadow-xl"
                      aria-label="Visit our office page"
                    >
                      <span className="relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl">
                        <Monogram px={44} />
                      </span>
                      <span className="flex flex-col">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-accent-foreground">
                          Our office
                        </span>
                        <span className="text-[13px] font-semibold tracking-tight text-foreground">
                          151-C, Etihad Town Phase 1
                        </span>
                      </span>
                      <ArrowRight className="ml-2 h-4 w-4 text-neutral-300" />
                    </motion.button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          </div>

          {/* Scroll cue */}
          <motion.button
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.4, duration: 0.6 }}
            onClick={() => document.getElementById("commission-band")?.scrollIntoView({ behavior: "smooth" })}
            className="mx-auto mt-12 flex flex-col items-center gap-1 text-muted-foreground transition-colors hover:text-primary"
            aria-label="Scroll to discover our 1% promise"
          >
            <span className="text-[11px] font-semibold uppercase tracking-[0.25em]">Scroll</span>
            <motion.span animate={{ y: [0, 6, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}>
              <ChevronDown className="h-5 w-5" />
            </motion.span>
          </motion.button>
        </div>
      </section>

      {/* ================= TRUST STATS BAND ================= */}
      <section className="w-full bg-mesh" aria-label="City Line Property in numbers">
        <div className="mx-auto w-full max-w-6xl px-4 pb-6 pt-10 sm:px-6 sm:pb-8 sm:pt-12">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={viewportOnce}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className="grid grid-cols-2 gap-3.5 md:grid-cols-4"
          >
          {[
            {
              label: "Live listings",
              value: <AnimatedNumber value={stats?.properties ?? null} className="text-gradient-animated tabular-nums" />,
              sub: "Verified · published daily",
            },
            {
              label: "Societies covered",
              value: <AnimatedNumber value={AREAS.length} className="text-gradient-animated tabular-nums" />,
              sub: "Only where we work on foot",
            },
            {
              label: "Commission",
              value: <span className="text-gradient-animated">1%</span>,
              sub: "Flat — confirmed in writing",
            },
            {
              label: "Hidden charges",
              value: <span className="text-gradient-animated tabular-nums">0</span>,
              sub: "No margin, no middlemen",
            },
          ].map((s) => (
            <div
              key={s.label}
              className="glass rounded-2xl border border-border px-4 py-5 text-center shadow-[0_18px_50px_-30px_rgba(15,118,110,0.28)] sm:px-6 sm:py-7"
            >
              <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{s.label}</p>
              <p className="mt-1.5 text-[23px] font-bold leading-none tracking-tight text-foreground sm:text-[30px]">
                {s.value}
              </p>
              <p className="mt-2 text-[11.5px] font-medium leading-snug text-muted-foreground">{s.sub}</p>
            </div>
          ))}
          </motion.div>
        </div>
      </section>

      {/* ================= EXPLORE ETIHAD TOWN ================= */}
      <section
        className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-24"
        aria-label="Explore Etihad Town — Phase 1 and Phase 2"
      >
        <motion.div variants={container} initial="hidden" whileInView="show" viewport={viewportOnce}>
          <motion.div variants={item} className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-foreground">Where we work</p>
              <h2 className="mt-1 text-[21px] font-semibold tracking-tight text-foreground sm:text-3xl">
                Explore Etihad Town.
              </h2>
            </div>
            <p className="max-w-sm text-[13.5px] leading-relaxed text-muted-foreground">
              Two phases, one main boulevard — and our own office in the middle of it.
              Every file is walked and verified on foot.
            </p>
          </motion.div>

          <div className="mt-6 grid gap-5 sm:mt-9 md:grid-cols-2">
            {EXPLORE_AREAS.map((g) => {
              const count = areaCounts[g.name] ?? 0;
              return (
                <motion.button
                  key={g.slug}
                  variants={pop}
                  whileHover={{ y: -4 }}
                  onClick={() => exploreArea(g.name)}
                  className="lift group relative block h-[248px] w-full overflow-hidden rounded-[1.75rem] text-left shadow-[0_30px_70px_-32px_rgba(15,23,42,0.45)] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:h-[380px]"
                  aria-label={`Explore properties in ${g.name}`}
                >
                  <Image
                    src={g.cover}
                    alt={g.name}
                    fill
                    sizes="(min-width: 768px) 50vw, 100vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.06]"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-neutral-950/80 via-neutral-950/35 to-transparent"
                    aria-hidden
                  />
                  {g.office && (
                    <span className="glass-chip absolute left-5 top-5 inline-flex items-center gap-1.5 rounded-full border border-white/60 px-3 py-1 text-[11.5px] font-semibold text-accent-foreground shadow-sm">
                      <MapPin className="h-3 w-3" />
                      Our office here
                    </span>
                  )}
                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
                    <h3 className="text-[22px] font-bold tracking-tight text-white sm:text-2xl">{g.name}</h3>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {g.goodFor.map((tag) => (
                        <span
                          key={tag}
                          className="glass-chip inline-flex items-center rounded-full border border-white/40 px-2.5 py-1 text-[11px] font-semibold text-accent-foreground"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/25 pt-4">
                      <span className="text-[12.5px] font-semibold text-white/80">
                        {count > 0
                          ? `${count} live ${count === 1 ? "listing" : "listings"}`
                          : "Files available on request"}
                      </span>
                      <span className="sheen inline-flex items-center gap-1.5 text-[13.5px] font-bold text-white transition-transform duration-300 group-hover:translate-x-1">
                        Explore Properties
                        <ArrowRight className="h-4 w-4" />
                      </span>
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>

          <motion.p variants={item} className="mt-6 text-center text-[13px] font-medium text-muted-foreground">
            Also serving <span className="font-semibold text-accent-foreground">Royal Enclave, Premier Enclave &amp; Overseas
            Block</span> —{" "}
            <button
              onClick={() => navigate({ name: "areas" })}
              className="font-semibold text-accent-foreground underline decoration-primary/30 underline-offset-4 transition-colors hover:decoration-primary"
            >
              see all five areas
            </button>
          </motion.p>
        </motion.div>
      </section>

      {/* ================= CATEGORIES ================= */}
      <section className="mx-auto w-full max-w-6xl px-4 pb-4 sm:px-6" aria-label="What we deal in">
        <motion.div variants={container} initial="hidden" whileInView="show" viewport={viewportOnce}>
          <motion.div variants={item} className="text-center">
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-foreground">What we deal in</p>
            <h2 className="mt-1 text-[21px] font-semibold tracking-tight text-foreground sm:text-3xl">
              Seven ways we can help you.
            </h2>
          </motion.div>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:mt-9 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4">
            {cats.map((c) => {
              const Icon = CATEGORY_ICONS[c.icon] ?? Building2;
              const count = typeCounts[c.slug] ?? 0;
              return (
                <motion.button
                  key={c.slug}
                  variants={pop}
                  whileHover={{ y: -5 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => browseType(c.slug)}
                  className="cat-card sheen group flex flex-col items-start rounded-2xl p-4 text-left sm:p-5"
                  style={
                    {
                      "--cat": c.color,
                      "--cat-tint": `${c.color}12`,
                      "--cat-tint-strong": `${c.color}1F`,
                      "--cat-soft": `${c.color}33`,
                      "--cat-glow": `${c.color}4D`,
                    } as CSSProperties
                  }
                  aria-label={`Browse ${c.name} — ${count} listings`}
                >
                  <span
                    className="flex h-11 w-11 items-center justify-center rounded-full text-white shadow-[0_6px_16px_-4px_var(--cat-glow)] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-110 group-hover:-rotate-6"
                    style={{ backgroundColor: c.color }}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="mt-3.5 text-[14.5px] font-semibold tracking-tight text-foreground">
                    {c.name}
                  </span>
                  <span className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-medium text-muted-foreground">
                    {count > 0 ? `${count} live ${count === 1 ? "listing" : "listings"}` : "Ask us for files"}
                    <ArrowRight
                      className="h-3 w-3 -translate-x-1 opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100"
                      style={{ color: c.color }}
                      aria-hidden
                    />
                  </span>
                </motion.button>
              );
            })}

            {/* filler tile → contact */}
            <motion.button
              variants={pop}
              whileHover={{ y: -5 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => navigate({ name: "contact" })}
              className="sheen group flex flex-col items-start rounded-2xl bg-[linear-gradient(135deg,#0F766E_0%,#0B5B54_60%,#084C46_100%)] p-4 text-left sm:p-5 shadow-[0_10px_28px_-14px_rgba(15,118,110,0.55)] transition-shadow duration-300 hover:shadow-[0_22px_44px_-14px_rgba(15,118,110,0.65)]"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/25 text-white transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-110 group-hover:rotate-6">
                <Phone className="h-5 w-5" />
              </span>
              <span className="mt-3.5 text-[14.5px] font-semibold tracking-tight text-white">
                Not sure? Talk to us
              </span>
              <span className="mt-0.5 text-[12px] font-medium text-[#C7EAE2]">
                Free advice — call {BUSINESS.phonePrimary}
              </span>
            </motion.button>
          </div>
        </motion.div>
      </section>

      {/* ================= FEATURED LISTINGS ================= */}
      <section className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6 sm:pt-20" aria-label="Featured listings">
        <motion.div
          {...{ initial: { opacity: 0, y: 20 }, whileInView: { opacity: 1, y: 0 }, viewport: viewportOnce, transition: { duration: 0.5, ease: "easeOut" } }}
          className="flex items-end justify-between gap-4"
        >
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-foreground">Handpicked for you</p>
            <span aria-hidden className="brand-gradient mt-1.5 block h-0.5 w-10 rounded-full" />
            <h2 className="mt-2 text-[21px] font-semibold tracking-tight text-foreground sm:text-3xl">
              Featured listings
            </h2>
          </div>
          <Button
            variant="ghost"
            onClick={() => navigate({ name: "properties" })}
            className="group hidden h-10 items-center gap-1.5 rounded-full text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground sm:inline-flex"
          >
            View all
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Button>
        </motion.div>

        <motion.div
          variants={container}
          initial="hidden"
          whileInView="show"
          viewport={viewportOnce}
          className="no-scrollbar -mx-4 mt-7 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0"
        >
          {!featuredLoaded
            ? Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="w-[272px] shrink-0 sm:w-[350px]">
                  <PropertyCardSkeleton />
                </div>
              ))
            : featured.length === 0
              ? (
                <div className="flex w-full items-center justify-center rounded-2xl border border-dashed border-border bg-muted/60 px-6 py-10 text-center text-sm text-muted-foreground">
                  Listings are being refreshed right now — please check back in a moment.
                </div>
              )
              : featured.map((p) => (
                <motion.div key={p.id} variants={item} className="w-[272px] shrink-0 snap-start sm:w-[350px]">
                  <PropertyCard property={p} />
                </motion.div>
              ))}
        </motion.div>

        <div className="mt-5 text-center sm:hidden">
          <Button
            variant="outline"
            onClick={() => navigate({ name: "properties" })}
            className="h-11 rounded-full border-border bg-card text-sm font-medium"
          >
            View all properties
            <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
        </div>
      </section>

      {/* ================= LATEST LISTINGS ================= */}
      <section className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6 sm:pt-20" aria-label="Latest listings">
        <motion.div
          {...{ initial: { opacity: 0, y: 20 }, whileInView: { opacity: 1, y: 0 }, viewport: viewportOnce, transition: { duration: 0.5, ease: "easeOut" } }}
          className="flex items-end justify-between gap-4"
        >
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-foreground">Just added to the board</p>
            <span aria-hidden className="brand-gradient mt-1.5 block h-0.5 w-10 rounded-full" />
            <h2 className="mt-2 text-[21px] font-semibold tracking-tight text-foreground sm:text-3xl">
              Latest listings
            </h2>
          </div>
          <Button
            variant="ghost"
            onClick={() => navigate({ name: "properties" })}
            className="group hidden h-10 items-center gap-1.5 rounded-full text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground sm:inline-flex"
          >
            View all
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Button>
        </motion.div>

        <motion.div
          variants={container}
          initial="hidden"
          whileInView="show"
          viewport={viewportOnce}
          className="no-scrollbar -mx-4 mt-7 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0"
        >
          {!latestLoaded
            ? Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="w-[272px] shrink-0 sm:w-[350px]">
                  <PropertyCardSkeleton />
                </div>
              ))
            : latest.length === 0
              ? null
              : latest.map((p) => (
                <motion.div key={p.id} variants={item} className="w-[272px] shrink-0 snap-start sm:w-[350px]">
                  <PropertyCard property={p} />
                </motion.div>
              ))}
        </motion.div>

        <div className="mt-5 text-center sm:hidden">
          <Button
            variant="outline"
            onClick={() => navigate({ name: "properties" })}
            className="h-11 rounded-full border-border bg-card text-sm font-medium"
          >
            View all properties
            <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
        </div>
      </section>

      {/* ================= LEAD MAGNET — PRICE LIST ================= */}
      <PriceListLead />

      {/* ================= AREAS (real interactive map) ================= */}
      <section className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6 sm:pt-20" aria-label="Explore the areas on the map">
        <motion.div variants={container} initial="hidden" whileInView="show" viewport={viewportOnce}>
          <motion.div variants={item} className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold uppercase tracking-wider text-accent-foreground">On the map</p>
              <h2 className="mt-1 text-[21px] font-semibold tracking-tight text-foreground sm:text-3xl">
                Real streets. Real files.
              </h2>
            </div>
            <p className="max-w-sm text-[13.5px] leading-relaxed text-muted-foreground">
              Every deal we close sits inside this pocket of Raiwind Road, Lahore —
              tap a pin to open its area guide.
            </p>
          </motion.div>
          <motion.div variants={item} className="mt-7">
            <RealMap
              className="h-[380px] w-full sm:h-[460px]"
              zoom={14}
              fitMarkers
              markers={[
                ...AREAS.map((a) => ({
                  id: a,
                  lat: AREA_COORDS[a]?.lat ?? OFFICE_COORD.lat,
                  lng: AREA_COORDS[a]?.lng ?? OFFICE_COORD.lng,
                  title: a,
                  subtitle: "Tap “View details” to open the area guide",
                  kind: "area" as const,
                })),
                {
                  id: "office",
                  lat: OFFICE_COORD.lat,
                  lng: OFFICE_COORD.lng,
                  title: "City Line Property — Office",
                  subtitle: BUSINESS.officeAddress,
                  kind: "office" as const,
                },
              ]}
              onSelect={(id) => {
                const slug = areaSlug(id);
                if (slug) navigate({ name: "area", slug });
              }}
            />
          </motion.div>
        </motion.div>
      </section>

      {/* ================= 3D TOURS TEASER ================= */}
      <section className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6 sm:pt-20" aria-label="Walk through properties in 3D">
        <motion.div variants={container} initial="hidden" whileInView="show" viewport={viewportOnce}>
          <motion.div variants={item} className="grid gap-6 lg:grid-cols-[1fr_1.4fr] lg:items-center lg:gap-10">
            <div>
              <p className="text-[13px] font-semibold uppercase tracking-wider text-accent-foreground">A City Line first</p>
              <h2 className="mt-1 text-[21px] font-semibold tracking-tight text-foreground sm:text-3xl">
                Step inside in 3D.
              </h2>
              <p className="mt-3 text-[13.5px] leading-relaxed text-muted-foreground sm:text-[15px]">
                Look all the way around a house, a plot or a finished interior —
                photoreal 360° views you can drag and explore. Every listing on
                City Line opens with its own 3D tour — no other property platform
                in Pakistan shows you a place like this.
              </p>
              <ul className="mt-4 space-y-2 text-[13.5px] text-muted-foreground">
                <li className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 shrink-0 text-teal-700" aria-hidden />
                  House exteriors, plots and interiors
                </li>
                <li className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 shrink-0 text-teal-700" aria-hidden />
                  Works on phone — share on WhatsApp
                </li>
              </ul>
              <Button
                onClick={() => navigate({ name: "properties" })}
                className="mt-5 h-11 rounded-full bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-600"
              >
                <Rotate3d className="mr-1.5 h-4 w-4" aria-hidden />
                Browse listings with 3D tours
              </Button>
            </div>
            <motion.div variants={item} ref={toursGateRef} className="relative">
              {toursInView ? (
                <PanoramaViewer
                  src="/images/tours/living-room.jpg"
                  alt="360 degree panorama of a modern living room — drag to look around"
                  label="Living room 3D tour preview"
                  className="h-[300px] w-full sm:h-[380px]"
                />
              ) : (
                <div className="h-[300px] w-full animate-pulse rounded-3xl bg-gradient-to-br from-muted to-accent sm:h-[380px]" aria-hidden />
              )}
            </motion.div>
          </motion.div>
        </motion.div>
      </section>

      {/* ================= WHY US ================= */}
      <section className="w-full bg-mesh" aria-label="Why choose City Line Property">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-20">
          <motion.div variants={container} initial="hidden" whileInView="show" viewport={viewportOnce}>
            <motion.div variants={item} className="text-center">
              <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-foreground">Why City Line</p>
              <h2 className="mt-1 text-[21px] font-semibold tracking-tight text-foreground sm:text-3xl">
                Property, minus the games.
              </h2>
            </motion.div>
            <motion.div variants={item} className="gradient-hairline mx-auto mt-6 w-full max-w-xs" aria-hidden />

            <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {WHY_US.map((w) => (
                <motion.div key={w.title} variants={item} className="h-full">
                  <TiltCard className="glass-strong lift h-full rounded-3xl border border-white/70 dark:border-white/10 p-5 shadow-[0_16px_44px_-24px_rgba(15,23,42,0.25)] sm:p-6">
                    <span className="brand-gradient flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-[0_8px_18px_-8px_rgba(15,118,110,0.6)]">
                      <w.icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-4 text-[15px] font-semibold tracking-tight text-foreground">{w.title}</h3>
                    <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">{w.text}</p>
                  </TiltCard>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* ================= PROCESS ================= */}
      <section className="mx-auto w-full max-w-6xl px-4 sm:px-6" aria-label="How a deal works">
        <motion.div variants={container} initial="hidden" whileInView="show" viewport={viewportOnce}>
          <motion.div variants={item} className="text-center">
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-foreground">How a deal works</p>
            <h2 className="mt-1 text-[21px] font-semibold tracking-tight text-foreground sm:text-3xl">
              Four steps. Zero surprises.
            </h2>
          </motion.div>

          <div className="relative mt-10 sm:mt-12">
            {/* connecting line — draws itself on scroll */}
            <motion.div
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 1.5, ease: "easeInOut", delay: 0.35 }}
              className="absolute left-[12%] right-[12%] top-7 hidden h-[3px] origin-left rounded-full bg-gradient-to-r from-primary/30 via-primary to-primary/30 sm:block"
              aria-hidden
            />
            <motion.div
              initial={{ scaleY: 0 }}
              whileInView={{ scaleY: 1 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 1.5, ease: "easeInOut", delay: 0.35 }}
              className="absolute bottom-10 left-7 top-10 w-[3px] origin-top rounded-full bg-gradient-to-b from-primary to-primary/20 sm:hidden"
              aria-hidden
            />

            <ol className="grid gap-8 sm:grid-cols-4 sm:gap-4">
              {PROCESS_STEPS.map((s, i) => (
                <motion.li key={s.title} variants={item} className="relative flex gap-5 sm:flex-col sm:items-center sm:gap-0 sm:text-center">
                  <span className="brand-gradient relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-extrabold text-white sm:h-14 sm:w-14 shadow-[0_8px_20px_-6px_rgba(15,118,110,0.6)] ring-4 ring-ring/15">
                    {i + 1}
                  </span>
                  <div className="sm:mt-5">
                    <span className="mb-2 hidden h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-foreground sm:flex sm:mx-auto">
                      <s.icon className="h-5 w-5" />
                    </span>
                    <h3 className="text-[15px] font-semibold tracking-tight text-foreground">{s.title}</h3>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{s.text}</p>
                  </div>
                </motion.li>
              ))}
            </ol>
          </div>
        </motion.div>
      </section>

      {/* ================= REQUIREMENT FORM ================= */}
      <section className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6 sm:pt-20" aria-label="Post your requirement">
        <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.1fr]">
          <motion.div
            variants={container}
            initial="hidden"
            whileInView="show"
            viewport={viewportOnce}
          >
            <motion.p variants={item} className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-foreground">
              Post your requirement
            </motion.p>
            <motion.h2 variants={item} className="mt-1 text-[21px] font-semibold tracking-tight text-foreground sm:text-3xl">
              Tell us once — we call you back.
            </motion.h2>
            <motion.p variants={item} className="mt-3 max-w-md text-[14.5px] leading-relaxed text-muted-foreground">
              Skip scrolling through fake ads. Post your requirement once and our team
              shortlists genuine files for you — usually within 48 hours.
            </motion.p>
            <motion.ul variants={container} className="mt-6 space-y-3.5">
              {[
                "A real call back within working hours — not a bot, not a call centre",
                "Only verified files from our five areas, matched to your budget",
                "1% commission confirmed in writing before anything moves",
              ].map((li) => (
                <motion.li key={li} variants={item} className="flex items-start gap-3 text-[14px] text-muted-foreground">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10">
                    <Check className="h-3 w-3 text-primary" />
                  </span>
                  {li}
                </motion.li>
              ))}
            </motion.ul>
            <motion.button
              variants={item}
              onClick={() => {
                trackWhatsAppClick("home-requirement");
                window.open(waLink("Hi City Line Property — I want to discuss a property requirement."), "_blank", "noopener");
              }}
              className="mt-7 inline-flex items-center gap-2 rounded-full border border-[#22C55E]/40 bg-card px-5 py-2.5 text-[13px] font-semibold text-[#15803D] dark:text-[#4ADE80] shadow-sm transition-colors hover:bg-[#22C55E]/10"
            >
              <MessageCircle className="h-4 w-4" />
              Or WhatsApp us right now
            </motion.button>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={viewportOnce}
            transition={{ duration: 0.6, ease: "easeOut" }}
            className="rounded-3xl border border-border bg-card p-5 shadow-[0_30px_70px_-30px_rgba(15,23,42,0.3)] sm:p-8"
          >
            <RequirementForm />
          </motion.div>
        </div>
      </section>


      {/* ================= FINAL CTA BAND ================= */}
      <section className="w-full bg-mesh-dark text-white" aria-label="Visit our office">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-20">
          <motion.div
            initial={{ opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={viewportOnce}
            transition={{ duration: 0.6, ease: "easeOut" }}
            className="glass-dark relative overflow-hidden rounded-3xl border border-white/10 p-6 text-center sm:p-10"
          >
            <div className="relative">
              <span className="mx-auto flex w-fit">
                <Monogram px={56} />
              </span>
              <h2 className="mx-auto mt-5 max-w-2xl text-[22px] font-bold tracking-tight text-white sm:mt-6 sm:text-4xl">
                Visit our office — <span className="text-[#5EB9A9]">151-C, Etihad Town Phase 1</span>
              </h2>
              <p className="mx-auto mt-3 max-w-md text-[14.5px] leading-relaxed text-[#C7EAE2]">
                Bring your requirement over a cup of chai. Direct dealing, honest advice
                and the same 1% commission — face to face.
              </p>
              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:mt-8 sm:flex-row">
                <Button
                  asChild
                  className="brand-gradient sheen h-11 rounded-full px-6 text-sm font-semibold text-white shadow-[0_10px_26px_-10px_rgba(0,0,0,0.45)] hover:opacity-95 sm:h-12 sm:px-7"
                >
                  <a href={`tel:${BUSINESS.telPrimary}`}>
                    <Phone className="mr-2 h-4 w-4" />
                    Call {BUSINESS.phonePrimary}
                  </a>
                </Button>
                <Button
                  asChild
                  className="h-12 rounded-full border border-white/20 bg-white/10 px-7 text-sm font-semibold text-white backdrop-blur-md hover:bg-white/15"
                >
                  <a
                    href={waLink("Hi City Line Property — I'd like to visit your office in Etihad Town Phase 1.")}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle className="mr-2 h-4 w-4" />
                    WhatsApp {BUSINESS.phoneSecondary}
                  </a>
                </Button>
              </div>
              <p className="mt-7 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-[12.5px] font-semibold text-white/60 ring-1 ring-white/20 backdrop-blur">
                <Clock className="h-4 w-4" />
                {BUSINESS.hours}
              </p>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
}
