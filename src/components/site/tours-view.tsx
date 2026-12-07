"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  BedDouble,
  Building2,
  Hand,
  LandPlot,
  Smartphone,
  Sofa,
  Sparkles,
  MapPin,
} from "lucide-react";
import { PanoramaViewer } from "@/components/site/panorama-viewer";
import { useAppStore } from "@/lib/store";
import { BUSINESS, telLink } from "@/lib/business";
import { trackEvent } from "@/lib/analytics";

/**
 * 3D Tours — photoreal 360° walkthroughs (house exterior, plot, interiors).
 * The signature feature: drag to look around, pinch to zoom. Nothing else
 * on the local market offers this.
 */

const TOURS = [
  {
    key: "exterior",
    label: "House Exterior",
    icon: Building2,
    src: "/images/tours/house-exterior.jpg",
    alt: "360 degree view of a modern house street in Etihad Town, Lahore",
    blurb:
      "Stand on the street and look all the way around — the house front, the boulevard, the neighbours, the sky. This is what a evening walk through the society feels like.",
  },
  {
    key: "plot",
    label: "Residential Plot",
    icon: LandPlot,
    src: "/images/tours/plot.jpg",
    alt: "360 degree view from the middle of a residential plot in a modern Lahore housing society",
    blurb:
      "Step onto an empty plot before you buy it. See the road position, the surrounding built houses and the sun direction — the details that decide a plot's real value.",
  },
  {
    key: "living",
    label: "Living Room",
    icon: Sofa,
    src: "/images/tours/living-room.jpg",
    alt: "360 degree panorama of a modern luxury living room interior",
    blurb:
      "Look around a finished modern living room — flooring, ceiling lighting, window light. What your house can look like when you build or buy with the right guidance.",
  },
  {
    key: "bedroom",
    label: "Bedroom",
    icon: BedDouble,
    src: "/images/tours/bedroom.jpg",
    alt: "360 degree panorama of a modern master bedroom interior",
    blurb:
      "A calm, modern master bedroom in 360° — wardrobe space, natural light and proportions you can actually feel, not guess from photos.",
  },
] as const;

type TourKey = (typeof TOURS)[number]["key"];

export function ToursView() {
  const { navigate } = useAppStore();
  const [active, setActive] = useState<TourKey>("exterior");
  const tour = TOURS.find((t) => t.key === active) ?? TOURS[0];

  const pick = (key: TourKey) => {
    setActive(key);
    trackEvent("tour_view", { tour: key });
  };

  return (
    <div className="flex flex-col">
      {/* ---- Hero ---- */}
      <section className="mx-auto w-full max-w-6xl px-4 pb-2 pt-8 sm:px-6 sm:pt-12">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          className="max-w-2xl"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-600/20 bg-teal-50 px-3 py-1 text-[11.5px] font-semibold uppercase tracking-wide text-teal-800">
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            360° Virtual Tours — a City Line first
          </span>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Step inside before you visit.
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground sm:text-base">
            Drag to look all the way around — houses, plots and interiors in real
            360°. No other property platform in Pakistan shows you a place like
            this. Move your mouse or finger across the view below and explore.
          </p>
        </motion.div>
      </section>

      {/* ---- Tabs + viewer ---- */}
      <section
        className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4 sm:px-6"
        aria-label="360 degree tour viewer"
      >
        <div
          className="flex gap-2 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label="Choose a 360 view"
        >
          {TOURS.map((t) => {
            const Icon = t.icon;
            const isActive = t.key === active;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={isActive}
                onClick={() => pick(t.key)}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-[13.5px] font-semibold transition-all ${
                  isActive
                    ? "border-transparent bg-teal-700 text-white shadow-sm"
                    : "border-border bg-background text-muted-foreground hover:border-teal-600/40 hover:text-teal-800"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="mt-3">
          <PanoramaViewer
            key={tour.key}
            src={tour.src}
            alt={tour.alt}
            label={tour.label}
            className="h-[380px] w-full sm:h-[480px] lg:h-[560px]"
          />
        </div>

        <motion.p
          key={tour.key}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="mx-auto mt-4 max-w-2xl text-center text-[14.5px] leading-relaxed text-muted-foreground"
        >
          {tour.blurb}
        </motion.p>
      </section>

      {/* ---- How it works ---- */}
      <section
        className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6"
        aria-label="About the 3D tours"
      >
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-border bg-card p-5">
            <Hand className="h-5 w-5 text-teal-700" aria-hidden />
            <h2 className="mt-3 text-[15px] font-semibold">Drag to explore</h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">
              Move your mouse or swipe your finger to look in every direction.
              Pinch or use the buttons to zoom in on details.
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5">
            <Smartphone className="h-5 w-5 text-teal-700" aria-hidden />
            <h2 className="mt-3 text-[15px] font-semibold">Works on your phone</h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">
              Full-screen, smooth and light on data — share a link on WhatsApp
              and your family can walk the street with you from anywhere.
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5">
            <MapPin className="h-5 w-5 text-teal-700" aria-hidden />
            <h2 className="mt-3 text-[15px] font-semibold">Etihad Town views</h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">
              Sample walkthroughs of the society we know street by street —
              Phase 1, Phase 2 and the enclaves. Visit the office for the real
              thing.
            </p>
          </div>
        </div>

        {/* CTA strip — dark like the privacy contact band */}
        <div className="gradient-border-dark mt-8 overflow-hidden rounded-3xl">
          <div className="bg-mesh-dark flex flex-col items-start gap-4 p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div>
              <h2 className="text-lg font-bold sm:text-xl">
                Want a 360° tour of a real plot or house?
              </h2>
              <p className="mt-1.5 max-w-xl text-[13.5px] leading-relaxed text-[#9BA8A3]">
                Tell us the block or the listing number — we will walk it with
                you live, on video or in person. Buying with us costs just 1%
                commission. Call {BUSINESS.phonePrimary}.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <a
                href={telLink()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-500"
              >
                Call the office
              </a>
              <button
                type="button"
                onClick={() => navigate({ name: "properties" })}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/20 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                Browse listings
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
