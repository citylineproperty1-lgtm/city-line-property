import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireDeptAdmin } from "@/lib/clients/auth";

/**
 * GET /api/clients/admin/audit — audit trail, newest first, filterable by
 * action prefix (?action=STAFF). Administrators only (spec §10/§12).
 */
export async function GET(req: NextRequest) {
  const g = await requireDeptAdmin();
  if ("res" in g) return g.res;

  const sp = req.nextUrl.searchParams;
  const action = sp.get("action");
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const size = Math.min(100, Math.max(10, Number(sp.get("size")) || 50));

  try {
    const where = action ? { action: { startsWith: action } } : {};
    const [total, rows] = await Promise.all([
      db.clientAuditLog.count({ where }),
      db.clientAuditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * size,
        take: size,
        include: { actor: { select: { id: true, name: true, role: true } } },
      }),
    ]);
    return Response.json({
      total,
      page,
      size,
      rows: rows.map((r) => ({
        id: r.id,
        actor: r.actor,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        detail: r.detail,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (e) {
    console.error("clients admin audit", e);
    return Response.json({ error: "Could not load the audit log" }, { status: 500 });
  }
}
