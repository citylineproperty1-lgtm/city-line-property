/**
 * Shared query-string parsing for requirement list endpoints (records list,
 * follow-ups context, admin CSV export) — one permission-aware builder.
 */
import type { Prisma } from "@prisma/client";
import type { SessionStaff } from "./auth";
import { requirementScopeWhere } from "./scope";
import { normalizePhone, phoneSearchKey } from "./phone";

export interface ListParams {
  where: Prisma.RequirementWhereInput;
  page: number;
  size: number;
  sort: string;
  archived: boolean;
}

export function parseListParams(url: URL, staff: SessionStaff): ListParams {
  const sp = url.searchParams;
  const scope = requirementScopeWhere(staff);
  const archived = sp.get("archived") === "true" && staff.role === "ADMIN";

  const and: Prisma.RequirementWhereInput[] = [
    scope,
    { client: { archived } }, // archived listing is an admin-only archive view
  ];

  const q = (sp.get("q") || "").trim();
  if (q) {
    const or: Prisma.RequirementWhereInput[] = [
      { client: { name: { contains: q, mode: "insensitive" } } },
      { client: { code: { contains: q, mode: "insensitive" } } },
      { summary: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
      { locationText: { contains: q, mode: "insensitive" } },
    ];
    // phone-ish query → normalized suffix match on phone / altPhone
    const norm = normalizePhone(q);
    if (norm.ok && norm.e164.length >= 10) {
      const key = phoneSearchKey(norm.e164);
      or.push({ client: { phone: { endsWith: key } } });
      or.push({ client: { altPhone: { endsWith: key } } });
    }
    and.push({ OR: or });
  }

  const category = sp.get("category");
  if (category) and.push({ category: { slug: category } });

  const societyId = sp.get("societyId");
  if (societyId) and.push({ societyId });

  const phaseId = sp.get("phaseId");
  if (phaseId) and.push({ phaseId });

  const blockId = sp.get("blockId");
  if (blockId) and.push({ blockId });

  const status = sp.get("status");
  if (status) {
    const list = status.split(",").map((s) => s.trim()).filter(Boolean);
    if (list.length) and.push({ status: { in: list } });
  }

  // staff filter — only meaningful for viewers authorized to see others
  const staffId = sp.get("staffId");
  if (staffId && (staff.role === "ADMIN" || staff.readAll)) {
    and.push({ OR: [{ assignedStaffId: staffId }, { createdByStaffId: staffId }] });
  }

  const sizeMarla = sp.get("sizeMarla");
  if (sizeMarla && Number.isFinite(Number(sizeMarla))) {
    and.push({ sizeMarla: Number(sizeMarla) });
  }

  const budgetFrom = sp.get("budgetFrom");
  if (budgetFrom && Number.isFinite(Number(budgetFrom))) {
    and.push({ OR: [{ budgetMax: { gte: Number(budgetFrom) } }, { budgetMin: { gte: Number(budgetFrom) } }] });
  }
  const budgetTo = sp.get("budgetTo");
  if (budgetTo && Number.isFinite(Number(budgetTo))) {
    and.push({ OR: [{ budgetMin: { lte: Number(budgetTo) } }, { budgetMax: { lte: Number(budgetTo) } }] });
  }

  const dateFrom = sp.get("dateFrom");
  if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
    and.push({ createdAt: { gte: new Date(`${dateFrom}T00:00:00+05:00`) } });
  }
  const dateTo = sp.get("dateTo");
  if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    and.push({ createdAt: { lte: new Date(`${dateTo}T23:59:59+05:00`) } });
  }

  const sort = sp.get("sort") || "newest";
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const size = Math.min(100, Math.max(5, Number(sp.get("size")) || 25));

  return { where: { AND: and }, page, size, sort, archived };
}

export function orderByFor(sort: string): Prisma.RequirementOrderByWithRelationInput {
  switch (sort) {
    case "oldest":
      return { createdAt: "asc" };
    case "budget_asc":
      return { budgetMax: { sort: "asc", nulls: "last" } };
    case "budget_desc":
      return { budgetMax: { sort: "desc", nulls: "last" } };
    default:
      return { createdAt: "desc" };
  }
}
