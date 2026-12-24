import { NextRequest } from "next/server";
import {
  destroyStaffSession,
  revokeCurrentStaffSession,
  assertSameOrigin,
  getSessionStaff,
  audit,
} from "@/lib/clients/auth";

/** POST /api/clients/auth/logout — server-side session revocation + cookie clear. */
export async function POST(req: NextRequest) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const staff = await getSessionStaff();
  if (staff) await audit(staff.id, "LOGOUT", "staffUser", staff.id);
  await revokeCurrentStaffSession();
  await destroyStaffSession();
  return Response.json({ ok: true });
}
