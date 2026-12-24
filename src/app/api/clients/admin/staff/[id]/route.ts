import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireDeptAdmin, assertSameOrigin, audit, hashPassword } from "@/lib/clients/auth";
import crypto from "node:crypto";

function tempPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(12);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("") + "!";
}

function notFound() {
  return Response.json({ error: "Staff account not found" }, { status: 404 });
}

async function otherActiveAdmins(excludeId: string): Promise<number> {
  return db.staffUser.count({ where: { role: "ADMIN", active: true, id: { not: excludeId } } });
}

/**
 * PATCH /api/clients/admin/staff/[id] — account management: activate /
 * deactivate (revokes access on the very next request — session checks
 * re-read the account), reset password (new temp password shown once),
 * toggle team-wide read / edit grants, change role. Guard rails: an admin
 * cannot deactivate themselves or remove the last active administrator.
 * Existing passwords are never displayed or logged (spec §3).
 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const g = await requireDeptAdmin();
  if ("res" in g) return g.res;
  const { id } = await ctx.params;

  let body: {
    deactivate?: boolean;
    activate?: boolean;
    resetPassword?: boolean;
    readAll?: boolean;
    editAll?: boolean;
    role?: "ADMIN" | "STAFF";
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  try {
    const target = await db.staffUser.findUnique({ where: { id } });
    if (!target) return notFound();

    if (body.deactivate) {
      if (target.id === g.staff.id) {
        return Response.json({ error: "You cannot deactivate your own account" }, { status: 400 });
      }
      if (target.role === "ADMIN" && (await otherActiveAdmins(target.id)) === 0) {
        return Response.json({ error: "Cannot deactivate the last active administrator" }, { status: 400 });
      }
      await db.staffUser.update({ where: { id }, data: { active: false } });
      await audit(g.staff.id, "STAFF_DEACTIVATE", "staffUser", id, { loginId: target.loginId });
      return Response.json({ ok: true, active: false });
    }

    if (body.activate) {
      await db.staffUser.update({ where: { id }, data: { active: true } });
      await audit(g.staff.id, "STAFF_ACTIVATE", "staffUser", id, { loginId: target.loginId });
      return Response.json({ ok: true, active: true });
    }

    if (body.resetPassword) {
      const pw = tempPassword();
      await db.staffUser.update({
        where: { id },
        data: { passwordHash: hashPassword(pw), mustChangePassword: true },
      });
      await audit(g.staff.id, "STAFF_PASSWORD_RESET", "staffUser", id, { loginId: target.loginId });
      // one-time temporary password — never stored in plaintext, never shown again
      return Response.json({ ok: true, tempPassword: pw });
    }

    if (typeof body.readAll === "boolean") {
      await db.staffUser.update({ where: { id }, data: { readAll: body.readAll } });
      await audit(g.staff.id, "STAFF_GRANT", "staffUser", id, { grant: "readAll", value: body.readAll });
      return Response.json({ ok: true, readAll: body.readAll });
    }

    if (typeof body.editAll === "boolean") {
      await db.staffUser.update({ where: { id }, data: { editAll: body.editAll } });
      await audit(g.staff.id, "STAFF_GRANT", "staffUser", id, { grant: "editAll", value: body.editAll });
      return Response.json({ ok: true, editAll: body.editAll });
    }

    if (body.role === "ADMIN" || body.role === "STAFF") {
      if (target.role === "ADMIN" && body.role === "STAFF" && (await otherActiveAdmins(target.id)) === 0) {
        return Response.json({ error: "Cannot demote the last active administrator" }, { status: 400 });
      }
      await db.staffUser.update({ where: { id }, data: { role: body.role } });
      await audit(g.staff.id, "STAFF_ROLE", "staffUser", id, { role: body.role });
      return Response.json({ ok: true, role: body.role });
    }

    return Response.json({ error: "Nothing to update" }, { status: 400 });
  } catch (e) {
    console.error("clients admin staff PATCH", e);
    return Response.json({ error: "Could not update the account" }, { status: 500 });
  }
}
