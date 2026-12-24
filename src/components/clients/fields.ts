/**
 * Category-driven form fields (spec §6) — the 7 seeded categories each show
 * their own field set; categories added later by the admin fall back to a
 * sensible generic set. No bedroom questions on plots, no block questions
 * on rentals.
 */
import type { Lookups, ReqDetails } from "@/lib/clients/types";

export interface CategoryConfig {
  rent: boolean; // monthly budget instead of sale budget
  sizeMarla: boolean;
  sizeSqft: boolean;
  bedrooms: boolean;
  bathrooms: boolean;
  corner: boolean;
  possession: boolean;
  roadWidth: boolean;
  parking: boolean;
  furnishing: boolean;
  floor: boolean;
  portion: boolean;
  construction: boolean;
  intendedUse: boolean;
}

const ALL_OFF: CategoryConfig = {
  rent: false, sizeMarla: false, sizeSqft: false, bedrooms: false, bathrooms: false,
  corner: false, possession: false, roadWidth: false, parking: false, furnishing: false,
  floor: false, portion: false, construction: false, intendedUse: false,
};

function cfg(partial: Partial<CategoryConfig>): CategoryConfig {
  return { ...ALL_OFF, ...partial };
}

export const CATEGORY_FIELDS: Record<string, CategoryConfig> = {
  "residential-plots": cfg({ sizeMarla: true, sizeSqft: true, corner: true, possession: true }),
  "commercial-plots": cfg({ sizeMarla: true, sizeSqft: true, corner: true, roadWidth: true, parking: true }),
  "houses-sale": cfg({ sizeMarla: true, sizeSqft: true, bedrooms: true, bathrooms: true, construction: true }),
  "houses-rent": cfg({ rent: true, sizeMarla: true, bedrooms: true, portion: true, furnishing: true }),
  apartments: cfg({ rent: true, sizeSqft: true, bedrooms: true, floor: true, furnishing: true }),
  "studio-rooms": cfg({ rent: true, furnishing: true }),
  "commercial-halls": cfg({ rent: true, sizeSqft: true, floor: true, parking: true, intendedUse: true }),
};

/** Default for admin-created categories that have no config. */
export const GENERIC_FIELDS: CategoryConfig = cfg({ sizeMarla: true, sizeSqft: true, rent: false });

export function fieldsForSlug(slug: string): CategoryConfig {
  return CATEGORY_FIELDS[slug] || GENERIC_FIELDS;
}

export const FURNISHING_OPTIONS = ["Unfurnished", "Semi Furnished", "Furnished"];
export const CONSTRUCTION_OPTIONS = ["Brand New", "Under Construction", "Resale"];
export const PARKING_OPTIONS = ["Parking Required", "Street Parking", "Not Needed"];
export const POSSESSION_OPTIONS = ["Ready for Possession", "After Transfer", "Flexible"];
export const ROAD_WIDTHS_PLACEHOLDER = "e.g. 30 ft, 40 ft";

/** Location picker model: known society → phase → block, or free text. */
export interface LocationSelection {
  societyId: string;
  phaseId: string;
  blockId: string;
  locationText: string;
}

export function locationLabel(
  sel: { societyId: string; phaseId: string; blockId: string; locationText: string },
  lookups: Lookups
): string {
  const society = lookups.societies.find((s) => s.id === sel.societyId)?.name || "";
  const phase = lookups.phases.find((p) => p.id === sel.phaseId)?.name || "";
  const block = lookups.blocks.find((b) => b.id === sel.blockId)?.name || "";
  if (society) return [society, phase, block].filter(Boolean).join(", ");
  return sel.locationText || "";
}

/** Build details JSON from the form state (only configured keys are kept). */
export function buildDetails(
  slug: string,
  state: {
    corner: boolean;
    possession: string;
    roadWidth: string;
    parking: string;
    bedrooms: string;
    bathrooms: string;
    construction: string;
    floor: string;
    portion: string;
    furnishing: string;
    intendedUse: string;
  }
): ReqDetails {
  const f = fieldsForSlug(slug);
  const out: ReqDetails = {};
  if (f.corner && state.corner) out.corner = true;
  if (f.possession && state.possession) out.possession = state.possession;
  if (f.roadWidth && state.roadWidth) out.roadWidth = state.roadWidth;
  if (f.parking && state.parking) out.parking = state.parking;
  if (f.bedrooms && state.bedrooms) out.bedrooms = Number(state.bedrooms) || undefined;
  if (f.bathrooms && state.bathrooms) out.bathrooms = Number(state.bathrooms) || undefined;
  if (f.construction && state.construction) out.construction = state.construction;
  if (f.floor && state.floor) out.floor = state.floor;
  if (f.portion && state.portion) out.portion = state.portion;
  if (f.furnishing && state.furnishing) out.furnishing = state.furnishing;
  if (f.intendedUse && state.intendedUse) out.intendedUse = state.intendedUse;
  return out;
}
