import { requireStaff } from "@/lib/clients/auth";

/** GET /api/clients/auth/me — current staff identity + effective permissions. */
export async function GET() {
  const g = await requireStaff();
  if ("res" in g) return g.res;
  return Response.json(g.staff);
}
