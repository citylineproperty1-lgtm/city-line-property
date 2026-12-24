/**
 * Permission scope helpers for the Client Department (spec §3/§7):
 *  - ADMIN sees/edits everything.
 *  - STAFF default: only records they created or are assigned to.
 *  - readAll grant: view every record. editAll grant: edit every record.
 * All of these run SERVER-SIDE on every read/write.
 */
import type { SessionStaff } from "./auth";
import type { Prisma } from "@prisma/client";

/** Visibility filter for Requirement queries (archived handled by callers). */
export function requirementScopeWhere(staff: SessionStaff): Prisma.RequirementWhereInput {
  if (staff.role === "ADMIN" || staff.readAll) return {};
  return {
    OR: [{ createdByStaffId: staff.id }, { assignedStaffId: staff.id }],
  };
}

/** Visibility filter for Client queries. */
export function clientScopeWhere(staff: SessionStaff): Prisma.ClientWhereInput {
  if (staff.role === "ADMIN" || staff.readAll) return {};
  return {
    requirements: {
      some: {
        OR: [{ createdByStaffId: staff.id }, { assignedStaffId: staff.id }],
      },
    },
  };
}

export function canViewRequirement(
  staff: SessionStaff,
  req: { createdByStaffId: string; assignedStaffId: string }
): boolean {
  if (staff.role === "ADMIN" || staff.readAll) return true;
  return req.createdByStaffId === staff.id || req.assignedStaffId === staff.id;
}

export function canEditRequirement(
  staff: SessionStaff,
  req: { createdByStaffId: string; assignedStaffId: string }
): boolean {
  if (staff.role === "ADMIN" || staff.editAll) return true;
  return req.createdByStaffId === staff.id || req.assignedStaffId === staff.id;
}
