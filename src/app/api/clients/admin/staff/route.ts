import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import {
  requireDeptAdmin,
  assertSameOrigin,
  audit,
  hashPassword,
} from "@/lib/clients/auth";
import crypto from "node:crypto";

function tempPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(12);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("") + "!";
}

/** GET /api/clients/admin/staff — account list (no password material). */
export async function GET() {
  const g = await requireDeptAdmin();
  if ("res" in g) return g.res;

  const rows = await db.staffUser.findMany({
    orderBy: [{ role: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      loginId: true,
      role: true,
      active: true,
      mustChangePassword: true,
      readAll: true,
      editAll: true,
      createdAt: true,
      lastLoginAt: true,
    },
  });
  return Response.json({
    staff: rows.map((r) => ({
      ...r,
      role: r.role === "ADMIN" ? "ADMIN" : "STAFF",
      createdAt: r.createdAt.toISOString(),
      lastLoginAt: r.lastLoginAt ? r.lastLoginAt.toISOString() : null,
    })),
  });
}

/**
 * POST /api/clients/admin/staff — create a staff account with a temporary
 * password (auto-generated or admin-supplied). The password is returned ONCE
 * in this response and stored only as a scrypt hash; mustChangePassword
 * forces a real password at first login (spec §3/§12).
 */
export async function POST(req: NextRequest) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const g = await requireDeptAdmin();
  if ("res" in g) return g.res;

  let body: { name?: string; loginId?: string; role?: string; password?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  const name = (body.name || "").trim().slice(0, 120);
  const loginId = (body.loginId || "").toLowerCase().trim().slice(0, 80);
  const role = body.role === "ADMIN" ? "ADMIN" : "STAFF";
  const password = body.password ? String(body.password) : tempPassword();

  if (name.length < 2) return Response.json({ error: "Staff name is required" }, { status: 400 });
  if (!/^[a-z0-9._@-]{3,80}$/.test(loginId)) {
    return Response.json(
      { error: "Login ID must be 3+ characters: letters, numbers, dot, dash, underscore or @" },
      { status: 400 }
    );
  }
  if (body.password && password.length < 8) {
    return Response.json({ error: "Temporary password must be at least 8 characters" }, { status: 400 });
  }

  try {
    const dup = await db.staffUser.findUnique({ where: { loginId }, select: { id: true } });
    if (dup) return Response.json({ error: "This login ID is already taken" }, { status: 409 });

    const user = await db.staffUser.create({
      data: {
        name,
        loginId,
        role,
        passwordHash: hashPassword(password),
        mustChangePassword: true,
      },
    });
    await audit(g.staff.id, "STAFF_CREATE", "staffUser", user.id, { loginId, role });

    return Response.json(
      {
        staff: {
          id: user.id,
          name: user.name,
          loginId: user.loginId,
          role: user.role,
          active: user.active,
          mustChangePassword: user.mustChangePassword,
          readAll: user.readAll,
          editAll: user.editAll,
          createdAt: user.createdAt.toISOString(),
          lastLoginAt: null,
        },
        // one-time temporary password — never stored in plaintext, never shown again
        tempPassword: password,
      },
      { status: 201 }
    );
  } catch (e) {
    console.error("clients admin staff POST", e);
    return Response.json({ error: "Could not create the account" }, { status: 500 });
  }
}
