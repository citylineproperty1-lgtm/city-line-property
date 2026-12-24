/**
 * Server-only CLIENT DEPARTMENT auth. Mirrors src/lib/auth.ts (scrypt +
 * HMAC-signed cookie) but is a SEPARATE realm: different cookie, tokens carry
 * scope:"clients" so an admin-panel token can never open this department and
 * vice-versa. Every permission decision re-reads the StaffUser row, so a
 * deactivated account or changed grant takes effect on the very next request.
 */
import { cookies } from "next/headers";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth";

export { hashPassword, verifyPassword };

const COOKIE_NAME = "clp_staff";
const MAX_AGE_SECONDS = 60 * 60 * 24; // 1 day per device (owner policy, same as admin panel)
const SECRET = process.env.ADMIN_SESSION_SECRET || "dev-only-secret-change-me";

export type StaffRole = "ADMIN" | "STAFF";

export interface SessionStaff {
  id: string;
  name: string;
  role: StaffRole;
  loginId: string;
  mustChangePassword: boolean;
  readAll: boolean;
  editAll: boolean;
}

/* ---------------- session token (HMAC-signed, scoped) ---------------- */

function b64url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
}

function makeToken(s: { id: string; name: string; role: string }): string {
  const body = b64url(
    JSON.stringify({
      id: s.id,
      name: s.name,
      role: s.role,
      scope: "clients", // realm tag — admin-panel tokens never carry this
      exp: Date.now() + MAX_AGE_SECONDS * 1000,
    })
  );
  return `${body}.${sign(body)}`;
}

function readToken(token: string | undefined): { id: string } | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      exp?: number;
      scope?: string;
      id?: string;
    };
    if (data.scope !== "clients") return null;
    if (typeof data.exp !== "number" || data.exp < Date.now()) return null;
    if (!data.id) return null;
    return { id: data.id };
  } catch {
    return null;
  }
}

/* ---------------- cookie session API ---------------- */

export async function createStaffSession(s: { id: string; name: string; role: string }): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE_NAME, makeToken(s), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
    secure: process.env.NODE_ENV === "production",
  });
}

export async function destroyStaffSession(): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE_NAME, "", { httpOnly: true, path: "/", maxAge: 0 });
}

function tokenHash(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function tokenExpiry(token: string): number {
  try {
    const body = token.split(".")[0] ?? "";
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { exp?: number };
    return typeof data.exp === "number" ? data.exp : Date.now() + MAX_AGE_SECONDS * 1000;
  } catch {
    return Date.now() + MAX_AGE_SECONDS * 1000;
  }
}

export async function revokeCurrentStaffSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  if (!token) return;
  try {
    const expiresAt = new Date(tokenExpiry(token));
    await db.revokedSession.upsert({
      where: { hash: tokenHash(token) },
      update: { expiresAt },
      create: { hash: tokenHash(token), expiresAt },
    });
    await db.revokedSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  } catch (e) {
    console.error("revokeCurrentStaffSession", e);
  }
}

/**
 * Resolve the current staff session. Order: verify signature → check the
 * token was not revoked (logout) → re-read the account (deactivated accounts,
 * changed role/grants and forced password changes apply IMMEDIATELY).
 */
export async function getSessionStaff(): Promise<SessionStaff | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  const parsed = readToken(token);
  if (!parsed || !token) return null;
  try {
    const revoked = await db.revokedSession.findUnique({
      where: { hash: tokenHash(token) },
      select: { hash: true },
    });
    if (revoked) return null;
  } catch (e) {
    console.error("getSessionStaff revocation check", e);
  }
  try {
    const row = await db.staffUser.findUnique({ where: { id: parsed.id } });
    if (!row || !row.active) return null;
    return {
      id: row.id,
      name: row.name,
      role: row.role === "ADMIN" ? "ADMIN" : "STAFF",
      loginId: row.loginId,
      mustChangePassword: row.mustChangePassword,
      readAll: row.readAll,
      editAll: row.editAll,
    };
  } catch (e) {
    console.error("getSessionStaff", e);
    return null;
  }
}

/* ---------------- API guards ---------------- */

/** Guard for department APIs — returns the Response to send, or null. */
export async function requireStaff(): Promise<{ staff: SessionStaff } | { res: Response }> {
  const staff = await getSessionStaff();
  if (!staff) return { res: Response.json({ error: "Unauthorized" }, { status: 401 }) };
  return { staff };
}

/** Guard for administrator-only APIs. */
export async function requireDeptAdmin(): Promise<{ staff: SessionStaff } | { res: Response }> {
  const r = await requireStaff();
  if ("res" in r) return r;
  if (r.staff.role !== "ADMIN") {
    return { res: Response.json({ error: "Administrator access required" }, { status: 403 }) };
  }
  return r;
}

/* ---------------- CSRF: same-origin enforcement for mutations ---------------- */

/**
 * Mutating requests (POST/PATCH/PUT/DELETE) must carry a same-origin Origin
 * header when the browser sends one. Cross-site forms/fetches are rejected —
 * defense-in-depth on top of SameSite=Lax cookies.
 */
export function assertSameOrigin(req: Request): Response | null {
  const method = req.method.toUpperCase();
  if (!["POST", "PATCH", "PUT", "DELETE"].includes(method)) return null;
  const origin = req.headers.get("origin");
  if (!origin) return null; // server-to-server / curl without Origin
  try {
    const o = new URL(origin);
    const host = req.headers.get("host");
    if (host && o.host !== host) {
      return Response.json({ error: "Cross-origin request rejected" }, { status: 403 });
    }
  } catch {
    return Response.json({ error: "Bad origin" }, { status: 403 });
  }
  return null;
}

/* ---------------- audit trail ---------------- */

export async function audit(
  actorId: string,
  action: string,
  entityType: string,
  entityId?: string,
  detail?: unknown
): Promise<void> {
  try {
    await db.clientAuditLog.create({
      data: {
        actorId,
        action,
        entityType,
        entityId: entityId ?? null,
        detail: detail === undefined ? "" : typeof detail === "string" ? detail : JSON.stringify(detail),
      },
    });
  } catch (e) {
    // Audit must never break the user flow — log loudly instead.
    console.error("audit write failed", action, e);
  }
}

/* ---------------- authentication ---------------- */

export async function authenticateStaff(
  loginId: string,
  password: string
): Promise<{ id: string; name: string; role: string } | null> {
  const user = await db.staffUser.findUnique({
    where: { loginId: loginId.toLowerCase().trim() },
  });
  if (!user || !user.active) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  return { id: user.id, name: user.name, role: user.role };
}
