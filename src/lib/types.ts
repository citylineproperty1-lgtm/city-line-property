/**
 * Shared types for City Line Property.
 * Categories are admin-managed (Category table); this file ships a fallback
 * list so the UI renders instantly even before the categories API responds.
 */
import type { AreaName } from "./business";

export type PropertyStatus = "SALE" | "RENT";

// AVAILABLE | RESERVED | SOLD | RENTED
export type ListingState = "AVAILABLE" | "RESERVED" | "SOLD" | "RENTED";

export type PropertyType =
  | "residential-plots"
  | "commercial-plots"
  | "houses"
  | "apartments"
  | "commercial-halls"
  | "flat-studio"
  | "for-rent"
  | string;

/** One 360° panorama scene inside a listing's 3D tour. */
export interface TourSceneRef {
  src: string;
  label: string;
}

export interface Property {
  id: string;
  title: string;
  slug: string;
  reference: string;
  description: string;
  price: number;
  status: PropertyStatus;
  type: PropertyType;
  beds: number;
  baths: number;
  area: number;
  address: string;
  city: string;
  district: string;
  images: string[];
  amenities: string[];
  // Admin-set 360° tour scenes (null → category defaults, see lib/tours.ts)
  tourScenes: TourSceneRef[] | null;
  featured: boolean;
  listingState: ListingState;
  published: boolean;
  yearBuilt: number;
  // Free text, e.g. "Available" — written by the admin, not a car count
  parking: string;
  views: number;
  createdAt: string;
}

export interface CategoryDef {
  slug: string;
  name: string;
  icon: string;
  color: string;
  description: string;
}

/** Fallback category list (mirrors the DB seed). Admin can manage these in the panel. */
export const CATEGORIES: CategoryDef[] = [
  { slug: "residential-plots", name: "Residential Plots", icon: "LandPlot", color: "#34C759", description: "3 Marla to 1 Kanal residential plots in every block" },
  { slug: "commercial-plots", name: "Commercial Plots", icon: "Store", color: "#FF9500", description: "Main-boulevard commercial plots with high footfall" },
  { slug: "houses", name: "Houses", icon: "Home", color: "#A2845E", description: "Brand-new and pre-owned houses, ready to move" },
  { slug: "apartments", name: "Apartments", icon: "Building2", color: "#30B0C7", description: "Modern apartments with premium amenities" },
  { slug: "commercial-halls", name: "Commercial Halls", icon: "Warehouse", color: "#AF52DE", description: "Halls and warehouses for business & investment" },
  { slug: "flat-studio", name: "Flat / Studio", icon: "BedDouble", color: "#FF2D55", description: "Compact flats and studios, ideal first investment" },
  { slug: "for-rent", name: "For Rent", icon: "KeyRound", color: "#007AFF", description: "Houses, apartments and halls available on rent" },
];

/** slug → display label (also understands legacy uppercase types). */
export const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c.slug, c.name])
);

/** Plot categories can't be rented — hidden from category dropdowns when the purpose is Rent. */
export const PLOT_CATEGORY_SLUGS: ReadonlySet<string> = new Set([
  "residential-plots",
  "commercial-plots",
]);

export function categoryLabel(type: string): string {
  if (CATEGORY_LABELS[type]) return CATEGORY_LABELS[type];
  if (TYPE_LABELS_LEGACY[type]) return TYPE_LABELS_LEGACY[type];
  return type.replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

const TYPE_LABELS_LEGACY: Record<string, string> = {
  HOUSE: "House",
  APARTMENT: "Apartment",
  VILLA: "Villa",
  PENTHOUSE: "Penthouse",
  TOWNHOUSE: "Townhouse",
  OFFICE: "Office",
  FARMHOUSE: "Farmhouse",
};

/** Back-compat alias used by older components. */
export const TYPE_LABELS = TYPE_LABELS_LEGACY;

/** Back-compat list for older filter UIs (slug-based). */
export const PROPERTY_TYPES: { value: PropertyType; label: string }[] = CATEGORIES.map(
  (c) => ({ value: c.slug, label: c.name })
);

export interface PropertyQuery {
  search?: string;
  status?: string;
  type?: string;
  beds?: number;
  minPrice?: number;
  maxPrice?: number;
  city?: string;
  district?: string;
  sort?: string;
  featured?: boolean;
  limit?: number;
  offset?: number;
  ids?: string;
}

export interface Lead {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  category: string | null;
  area: string | null;
  budget: number | null;
  message: string;
  propertyId: string | null;
  property?: { id: string; title: string } | null;
  source: string;
  status: string;
  notes: string | null;
  waStatus: string;
  waSentAt: string | null;
  waError: string | null;
  /** Next follow-up reminder (ISO) — self-healing column, optional. */
  followUpAt?: string | null;
  /** Last time the team actually reached this lead (ISO). */
  lastContactedAt?: string | null;
  /** Phase 3 — AI triage (auto on intake, re-runnable from the panel). */
  aiSummary?: string | null;
  /** HOT | WARM | COLD */
  aiPriority?: string | null;
  /** BUY | SELL | RENT | COMMERCIAL_RENT | INVEST | OTHER */
  aiIntent?: string | null;
  /** URDU | ENGLISH | UNKNOWN — AI guess of the customer's language. */
  aiLanguage?: string | null;
  aiAnalyzedAt?: string | null;
  /** CRM activity timeline (latest last) — status changes, notes, WhatsApp, visits. */
  activities?: LeadActivity[];
  createdAt: string;
}

/** One entry in a lead's CRM activity timeline. */
export interface LeadActivity {
  at: string;
  type: "status" | "note" | "followup" | "contacted" | "whatsapp" | "visit" | string;
  detail: string;
}

/** Scheduled property viewing, managed from the admin Visits tab. */
export interface SiteVisit {
  id: string;
  name: string;
  phone: string;
  propertyId: string | null;
  property?: { id: string; title: string } | null;
  area: string | null;
  scheduledAt: string;
  status: "PLANNED" | "DONE" | "NO_SHOW" | "CANCELLED" | string;
  notes: string | null;
  createdAt: string;
}

export interface LeadInput {
  name: string;
  phone: string;
  email?: string;
  category?: string;
  area?: string;
  budget?: number;
  message: string;
  propertyId?: string;
  source?: string;
}

export interface PlatformStats {
  properties: number;
  forSale: number;
  forRent: number;
  cities: number;
  districts: number;
  leads: number;
}

export const LEAD_STATUSES = ["NEW", "CONTACTED", "SITE_VISIT", "NEGOTIATION", "WON", "LOST"] as const;

export const LISTING_STATES = ["AVAILABLE", "RESERVED", "SOLD", "RENTED"] as const;

/* ---------------- Phase 2 — B2B finder (floor leasing) ---------------- */

/** One company found by the B2B finder (stored in B2BProspect). */
export interface B2BProspect {
  id: string;
  companyName: string;
  industry: string;
  website: string;
  email: string;
  phone: string;
  address: string;
  size: string;
  city: string;
  sourceUrl: string;
  sourceQuery: string;
  status: string;
  pitchDraft: string | null;
  pitchAt: string | null;
  /** Last SMTP send of the intro email (ISO) — daily-cap counter. */
  lastEmailedAt: string | null;
  notes: string | null;
  activities: ProspectActivity[];
  createdAt: string;
  updatedAt: string;
}

export interface ProspectActivity {
  at: string;
  type: "found" | "pitch" | "email" | "status" | "note" | string;
  detail: string;
}

export const B2B_STATUSES = [
  "NEW",
  "EMAILED",
  "REPLIED",
  "INTERESTED",
  "MEETING",
  "NOT_INTERESTED",
  "CLOSED",
] as const;

/** Result of one "Find companies" run (POST /api/admin/b2b/find). */
export interface B2BFindResult {
  found: number;
  added: number;
  duplicates: number;
  /** New rows that carry an email (from search snippets + website harvest). */
  emailsFound?: number;
  /** Emails recovered by opening company websites during this run. */
  harvestFilled?: number;
  prospects: { id: string; companyName: string; status: string }[];
  query: string[];
}

/** POST /api/admin/b2b/harvest-emails — fill missing emails from websites. */
export interface B2BHarvestResult {
  checked: number;
  filled: number;
  updates: { id: string; companyName: string; email: string }[];
}

/** Daily CRM report (Phase 3) — GET /api/admin/reports/daily. */
export interface DailyReportData {
  report: {
    date: string;
    dateLabel: string;
    stats: {
      newLeads: number;
      hotOpen: number;
      followUpsToday: number;
      followUpsOverdue: number;
      visitsToday: number;
      b2b: {
        total: number;
        newToday: number;
        emailed: number;
        replied: number;
        interested: number;
        meeting: number;
      };
    };
    newLeadRows: Array<{
      name: string;
      priority: string | null;
      intent: string | null;
      area: string | null;
      budget: number | null;
      message: string;
      status: string;
    }>;
    advice: string;
    briefing: string;
  };
  last: {
    date: string;
    dateLabel: string;
    briefing: string;
    pushStatus: string;
    pushedAt: string;
  } | null;
}
