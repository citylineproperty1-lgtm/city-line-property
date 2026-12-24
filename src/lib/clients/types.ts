/**
 * Shared (server + client) types for the Client Department UI.
 */

export type StaffRole = "ADMIN" | "STAFF";

export interface MeInfo {
  id: string;
  name: string;
  role: StaffRole;
  loginId: string;
  mustChangePassword: boolean;
  readAll: boolean;
  editAll: boolean;
}

export interface StaffRow {
  id: string;
  name: string;
  loginId: string;
  role: StaffRole;
  active: boolean;
  mustChangePassword: boolean;
  readAll: boolean;
  editAll: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface Lookups {
  categories: { id: string; name: string; slug: string; active: boolean; sortOrder: number }[];
  societies: { id: string; name: string; marlaSqft: number; active: boolean }[];
  phases: { id: string; name: string; societyId: string; active: boolean }[];
  blocks: { id: string; name: string; phaseId: string; kind: "RESIDENTIAL" | "COMMERCIAL"; active: boolean }[];
}

export interface ClientLite {
  id: string;
  code: string;
  name: string;
  phone: string;
  phoneDisplay: string;
  altPhone?: string | null;
  altPhoneDisplay?: string | null;
  archived: boolean;
}

export interface StaffLite {
  id: string;
  name: string;
  role: StaffRole;
}

export interface FollowUpRow {
  id: string;
  requirementId: string;
  note: string;
  outcome: string;
  dueAt: string | null;
  completedAt: string | null;
  createdBy: StaffLite;
  createdAt: string;
}

/** Follow-up with its requirement/client context — dashboard & follow-up page. */
export interface FollowUpItem extends FollowUpRow {
  requirementSummary: string;
  requirementStatus: ReqStatus;
  client: { id: string; code: string; name: string; phone: string; phoneDisplay: string };
  category: { name: string; slug: string };
}

/** Category-specific extras (parsed JSON on the wire). */
export interface ReqDetails {
  corner?: boolean;
  possession?: string;
  roadWidth?: string;
  parking?: string;
  bedrooms?: number;
  bathrooms?: number;
  construction?: string;
  floor?: string;
  portion?: string;
  furnishing?: string;
  intendedUse?: string;
  other?: string;
}

export interface RequirementRow {
  id: string;
  summary: string;
  description: string;
  status: ReqStatus;
  details: ReqDetails;
  sizeMarla: number | null;
  sizeSqft: number | null;
  budgetMin: number | null;
  budgetMax: number | null;
  locationText: string;
  category: { id: string; name: string; slug: string };
  society: { id: string; name: string; marlaSqft: number } | null;
  phase: { id: string; name: string } | null;
  block: { id: string; name: string; kind: string } | null;
  client: ClientLite;
  assignedStaff: StaffLite;
  createdBy: StaffLite;
  nextFollowUp: { id: string; dueAt: string } | null;
  followUpsCount: number;
  createdAt: string;
  updatedAt: string;
}

export type ReqStatus = "NEW" | "CONTACTED" | "INTERESTED" | "FOLLOW_UP" | "CLOSED" | "NOT_INTERESTED";

export const REQ_STATUSES: ReqStatus[] = [
  "NEW",
  "CONTACTED",
  "INTERESTED",
  "FOLLOW_UP",
  "CLOSED",
  "NOT_INTERESTED",
];

export const STATUS_LABEL: Record<ReqStatus, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  INTERESTED: "Interested",
  FOLLOW_UP: "Follow-up",
  CLOSED: "Closed",
  NOT_INTERESTED: "Not Interested",
};

export interface SummaryData {
  totalClients: number;
  activeRequirements: number;
  newToday: number;
  categoryCounts: { categoryId: string; name: string; slug: string; count: number }[];
  upcoming: FollowUpRow[];
  overdue: FollowUpRow[];
  recent: RequirementRow[];
}

export interface AdminOverview {
  totalClients: number;
  archivedClients: number;
  activeRequirements: number;
  newToday: number;
  staffCount: number;
  activeStaff: number;
  categoryCounts: { name: string; count: number }[];
  overdueFollowUps: number;
  upcomingFollowUps: number;
  staffActivity: { id: string; name: string; records: number; followUps: number; lastLoginAt: string | null; active: boolean; role: StaffRole }[];
}

export interface AuditRow {
  id: string;
  actor: StaffLite;
  action: string;
  entityType: string;
  entityId: string | null;
  detail: string;
  createdAt: string;
}
