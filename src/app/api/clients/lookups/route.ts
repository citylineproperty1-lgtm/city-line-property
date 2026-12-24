import { db } from "@/lib/db";
import { requireStaff } from "@/lib/clients/auth";
import type { Lookups } from "@/lib/clients/types";

/**
 * GET /api/clients/lookups — categories, societies, phases, blocks.
 * Administrators receive inactive rows too (management UI); staff receive
 * active rows only.
 */
export async function GET() {
  const g = await requireStaff();
  if ("res" in g) return g.res;
  const staff = g.staff;
  const showAll = staff.role === "ADMIN";

  try {
    const [categories, societies, phases, blocks] = await Promise.all([
      db.clientCategory.findMany({ orderBy: { sortOrder: "asc" } }),
      db.society.findMany({ orderBy: { name: "asc" } }),
      db.phase.findMany({ orderBy: { name: "asc" } }),
      db.block.findMany({ orderBy: [{ name: "asc" }] }),
    ]);

    const data: Lookups = {
      categories: categories
        .filter((c) => showAll || c.active)
        .map((c) => ({ id: c.id, name: c.name, slug: c.slug, active: c.active, sortOrder: c.sortOrder })),
      societies: societies
        .filter((s) => showAll || s.active)
        .map((s) => ({ id: s.id, name: s.name, marlaSqft: s.marlaSqft, active: s.active })),
      phases: phases
        .filter((p) => showAll || p.active)
        .map((p) => ({ id: p.id, name: p.name, societyId: p.societyId, active: p.active })),
      blocks: blocks
        .filter((b) => showAll || b.active)
        .map((b) => ({
          id: b.id,
          name: b.name,
          phaseId: b.phaseId,
          kind: b.kind === "COMMERCIAL" ? "COMMERCIAL" : "RESIDENTIAL",
          active: b.active,
        })),
    };
    return Response.json(data);
  } catch (e) {
    console.error("clients lookups", e);
    return Response.json({ error: "Could not load lookups" }, { status: 500 });
  }
}
