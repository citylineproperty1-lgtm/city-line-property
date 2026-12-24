import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import {
  requireStaff,
  assertSameOrigin,
  audit,
  verifyPassword,
  hashPassword,
} from "@/lib/clients/auth";

/**
 * POST /api/clients/auth/password — change own password (also completes the
 * forced first-login change). Requires the CURRENT password, min 8 chars,
 * must differ from the old one. Never logs or returns any password.
 */
export async function POST(req: NextRequest) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const g = await requireStaff();
  if ("res" in g) return g.res;
  const staff = g.staff;

  let body: { currentPassword?: string; newPassword?: string };
  try {
    body = (await req.json()) as { currentPassword?: string; newPassword?: string };
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  const current = body.currentPassword || "";
  const next = body.newPassword || "";
  if (!current || !next) {
    return Response.json({ error: "Current and new password are required" }, { status: 400 });
  }
  if (next.length < 8) {
    return Response.json({ error: "New password must be at least 8 characters" }, { status: 400 });
  }
  if (next === current) {
    return Response.json({ error: "New password must be different from the current one" }, { status: 400 });
  }

  try {
    const row = await db.staffUser.findUnique({ where: { id: staff.id } });
    if (!row || !row.active) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!verifyPassword(current, row.passwordHash)) {
      await audit(staff.id, "PASSWORD_CHANGE_FAILED", "staffUser", staff.id);
      return Response.json({ error: "Current password is incorrect" }, { status: 400 });
    }
    await db.staffUser.update({
      where: { id: staff.id },
      data: { passwordHash: hashPassword(next), mustChangePassword: false },
    });
    await audit(staff.id, "PASSWORD_CHANGE", "staffUser", staff.id);
    return Response.json({ ok: true, mustChangePassword: false });
  } catch (e) {
    console.error("clients password change", e);
    return Response.json({ error: "Could not change password, please try again" }, { status: 500 });
  }
}
