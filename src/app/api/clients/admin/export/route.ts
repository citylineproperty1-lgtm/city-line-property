import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireDeptAdmin, audit } from "@/lib/clients/auth";
import { parseListParams, orderByFor } from "@/lib/clients/list";
import { fmtKarachi } from "@/lib/clients/time";
import { STATUS_LABEL } from "@/lib/clients/types";

const MAX_ROWS = 5000;

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * GET /api/clients/admin/export — CSV export for approved filters
 * (administrators only, every export is audit-logged, spec §10/§12).
 * The export honours the same filters as the records list.
 */
export async function GET(req: NextRequest) {
  const g = await requireDeptAdmin();
  if ("res" in g) return g.res;

  try {
    const { where, sort } = parseListParams(req.nextUrl, g.staff);
    const rows = await db.requirement.findMany({
      where,
      orderBy: orderByFor(sort),
      take: MAX_ROWS,
      include: {
        client: true,
        category: true,
        society: true,
        phase: true,
        block: true,
        assignedStaff: true,
        createdBy: true,
        followUps: { where: { completedAt: null, dueAt: { not: null } }, orderBy: { dueAt: "asc" }, take: 1 },
      },
    });

    const header = [
      "Client ID",
      "Client Name",
      "Phone",
      "Alt Phone",
      "Category",
      "Society",
      "Phase",
      "Block",
      "Location (free text)",
      "Size (Marla)",
      "Size (sqft)",
      "Budget Min (PKR)",
      "Budget Max (PKR)",
      "Requirement Summary",
      "Status",
      "Assigned Staff",
      "Created By",
      "Created At (PKT)",
      "Next Follow-up (PKT)",
    ];
    const lines = [header.map(csvCell).join(",")];
    for (const r of rows) {
      lines.push(
        [
          r.client.code,
          r.client.name,
          r.client.phoneDisplay,
          r.client.altPhoneDisplay || "",
          r.category.name,
          r.society?.name || "",
          r.phase?.name || "",
          r.block ? `${r.block.name} (${r.block.kind.toLowerCase()})` : "",
          r.locationText,
          r.sizeMarla ?? "",
          r.sizeSqft ?? "",
          r.budgetMin ?? "",
          r.budgetMax ?? "",
          r.summary,
          STATUS_LABEL[r.status as keyof typeof STATUS_LABEL] || r.status,
          r.assignedStaff.name,
          r.createdBy.name,
          fmtKarachi(r.createdAt),
          r.followUps[0]?.dueAt ? fmtKarachi(r.followUps[0].dueAt) : "",
        ]
          .map(csvCell)
          .join(",")
      );
    }

    await audit(g.staff.id, "EXPORT", "export", undefined, {
      filters: Object.fromEntries(req.nextUrl.searchParams.entries()),
      rows: rows.length,
    });

    const stamp = new Date().toISOString().slice(0, 10);
    // UTF-8 BOM so Excel opens Urdu/Arabic names correctly
    const body = "\uFEFF" + lines.join("\r\n");
    return new Response(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="cityline-clients-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("clients admin export", e);
    return Response.json({ error: "Could not export" }, { status: 500 });
  }
}
