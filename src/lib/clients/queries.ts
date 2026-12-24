/**
 * Shared Prisma select/include + row mapper for Requirement — one source of
 * truth for list, profile, summary and export endpoints.
 */
import type { Requirement, Prisma } from "@prisma/client";
import type { RequirementRow, ReqDetails } from "./types";

export const requirementInclude = {
  client: {
    select: {
      id: true,
      code: true,
      name: true,
      phone: true,
      phoneDisplay: true,
      altPhone: true,
      altPhoneDisplay: true,
      archived: true,
    },
  },
  category: { select: { id: true, name: true, slug: true } },
  society: { select: { id: true, name: true, marlaSqft: true } },
  phase: { select: { id: true, name: true } },
  block: { select: { id: true, name: true, kind: true } },
  assignedStaff: { select: { id: true, name: true, role: true } },
  createdBy: { select: { id: true, name: true, role: true } },
  followUps: {
    // next open follow-up (earliest scheduled, not yet completed)
    where: { completedAt: null, dueAt: { not: null } },
    orderBy: { dueAt: "asc" as const },
    take: 1,
    select: { id: true, dueAt: true },
  },
  _count: { select: { followUps: true } },
} satisfies Prisma.RequirementInclude;

export type RequirementWithRelations = Prisma.RequirementGetPayload<{
  include: typeof requirementInclude;
}>;

export function toRequirementRow(r: RequirementWithRelations): RequirementRow {
  let details: ReqDetails = {};
  try {
    const parsed = JSON.parse(r.details || "{}") as ReqDetails;
    if (parsed && typeof parsed === "object") details = parsed;
  } catch {
    details = {};
  }
  return {
    id: r.id,
    summary: r.summary,
    description: r.description,
    status: r.status as RequirementRow["status"],
    details,
    sizeMarla: r.sizeMarla,
    sizeSqft: r.sizeSqft,
    budgetMin: r.budgetMin,
    budgetMax: r.budgetMax,
    locationText: r.locationText,
    category: r.category,
    society: r.society,
    phase: r.phase,
    block: r.block,
    client: r.client,
    assignedStaff: r.assignedStaff,
    createdBy: r.createdBy,
    nextFollowUp: r.followUps[0]
      ? { id: r.followUps[0].id, dueAt: new Date(r.followUps[0].dueAt as Date).toISOString() }
      : null,
    followUpsCount: r._count.followUps,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** A few Requirement fields by column name (used by PATCH validation). */
export type RequirementFields = Pick<
  Requirement,
  | "locationText"
  | "sizeMarla"
  | "sizeSqft"
  | "budgetMin"
  | "budgetMax"
  | "details"
  | "summary"
  | "description"
  | "status"
  | "societyId"
  | "phaseId"
  | "blockId"
  | "categoryId"
  | "assignedStaffId"
>;
