import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/clients/auth";
import { clientScopeWhere } from "@/lib/clients/scope";
import { normalizePhone } from "@/lib/clients/phone";

/**
 * GET /api/clients/phone-lookup?phone=… — duplicate-phone warning source.
 * Matches ONLY clients within the viewer's permitted scope (spec §15: the
 * warning must not leak unauthorized records).
 */
export async function GET(req: NextRequest) {
  const g = await requireStaff();
  if ("res" in g) return g.res;

  const raw = req.nextUrl.searchParams.get("phone") || "";
  const norm = normalizePhone(raw);
  if (!norm.ok) return Response.json({ error: norm.error }, { status: 400 });

  try {
    const matches = await db.client.findMany({
      where: {
        archived: false,
        ...clientScopeWhere(g.staff),
        OR: [{ phone: norm.e164 }, { altPhone: norm.e164 }],
      },
      select: {
        id: true,
        code: true,
        name: true,
        phoneDisplay: true,
        _count: { select: { requirements: true } },
      },
      take: 5,
      orderBy: { createdAt: "desc" },
    });
    return Response.json({
      normalized: { e164: norm.e164, display: norm.display },
      matches: matches.map((m) => ({
        id: m.id,
        code: m.code,
        name: m.name,
        phoneDisplay: m.phoneDisplay,
        requirements: m._count.requirements,
      })),
    });
  } catch (e) {
    console.error("clients phone-lookup", e);
    return Response.json({ error: "Lookup failed" }, { status: 500 });
  }
}
