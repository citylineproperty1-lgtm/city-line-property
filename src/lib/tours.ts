/**
 * Per-listing 3D tour scenes.
 *
 * Every ad on City Line carries its own "3D Virtual Tour" section inside the
 * listing page (property-detail.tsx). The scenes shown are resolved here:
 *
 *  1. Admin-set custom scenes (Property.tourScenes JSON) win.
 *  2. Otherwise a sensible default set is picked by the listing's category —
 *     houses get exterior + interiors, plots get plot + street, etc.
 *
 * Panoramas are photoreal AI renders (public/images/tours/), served as
 * equirectangular 360° spheres by panorama-viewer.tsx (lazy three.js).
 */

export interface TourScene {
  /** Panorama image path (or absolute URL) — equirectangular 2:1 render. */
  src: string;
  /** Short chip label, e.g. "Living room". */
  label: string;
}

const SCENE_LIBRARY: Record<string, TourScene> = {
  exterior: {
    src: "/images/tours/house-exterior.jpg",
    label: "House exterior",
  },
  plot: {
    src: "/images/tours/plot.jpg",
    label: "Plot & street",
  },
  living: {
    src: "/images/tours/living-room.jpg",
    label: "Living room",
  },
  bedroom: {
    src: "/images/tours/bedroom.jpg",
    label: "Bedroom",
  },
  kitchen: {
    src: "/images/tours/kitchen.jpg",
    label: "Kitchen",
  },
};

/** Default scene keys per listing category slug (fallback: generic set). */
const DEFAULTS_BY_TYPE: Record<string, string[]> = {
  houses: ["exterior", "living", "bedroom", "kitchen"],
  apartments: ["living", "bedroom", "kitchen"],
  "flat-studio": ["living", "bedroom", "kitchen"],
  "for-rent": ["living", "bedroom", "kitchen", "exterior"],
  "residential-plots": ["plot", "exterior"],
  "commercial-plots": ["plot", "exterior"],
  "commercial-halls": ["plot", "exterior"],
};

const GENERIC_DEFAULTS = ["exterior", "living", "plot"];

/** Parse the admin JSON column safely (null / junk → null). */
export function parseTourScenes(raw: string | null | undefined): TourScene[] | null {
  if (!raw) return null;
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return null;
    const scenes = arr
      .filter(
        (s): s is { src: string; label?: string } =>
          s && typeof s === "object" && typeof (s as { src?: unknown }).src === "string"
      )
      .map((s) => ({
        src: s.src,
        label: typeof s.label === "string" && s.label.trim() ? s.label.trim() : "360° view",
      }));
    return scenes.length > 0 ? scenes : null;
  } catch {
    return null;
  }
}

/**
 * Scenes for a listing: admin custom set first, then the category default.
 * Never returns an empty array — every ad gets a 3D tour.
 */
export function resolveTourScenes(
  customRaw: string | null | undefined,
  type: string
): TourScene[] {
  const custom = parseTourScenes(customRaw);
  if (custom) return custom;
  const keys = DEFAULTS_BY_TYPE[type] ?? GENERIC_DEFAULTS;
  return keys.map((k) => SCENE_LIBRARY[k]).filter(Boolean);
}
