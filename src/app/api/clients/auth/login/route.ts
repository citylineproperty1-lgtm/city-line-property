import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import {
  authenticateStaff,
  createStaffSession,
  audit,
  assertSameOrigin,
} from "@/lib/clients/auth";
import { rateLimit, clientIp, pruneRateLimits } from "@/lib/clients/rate-limit";

/**
 * POST /api/clients/auth/login — department staff login.
 * Rate-limited (5 attempts / 15 min per IP and per login ID), generic error
 * message (no account enumeration), audit trail on success and on failures
 * for EXISTING accounts (actor = that account).
 */
export async function POST(req: NextRequest) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  pruneRateLimits();

  const ip = clientIp(req);
  let body: { loginId?: string; password?: string };
  try {
    body = (await req.json()) as { loginId?: string; password?: string };
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  const loginId = (body.loginId || "").toLowerCase().trim();
  const password = body.password || "";
  if (!loginId || !password) {
    return Response.json({ error: "Login ID and password are required" }, { status: 400 });
  }

  const ipLimit = rateLimit(`login:ip:${ip}`, 10, 15 * 60_000);
  const idLimit = rateLimit(`login:id:${loginId}`, 5, 15 * 60_000);
  if (!ipLimit.allowed || !idLimit.allowed) {
    return Response.json(
      { error: `Too many attempts. Try again in ${Math.max(ipLimit.retryAfterSec, idLimit.retryAfterSec)} seconds.` },
      { status: 429 }
    );
  }

  try {
    const user = await authenticateStaff(loginId, password);
    if (!user) {
      // audit only when the account exists (no actor otherwise)
      const known = await db.staffUser.findUnique({ where: { loginId }, select: { id: true } });
      if (known) await audit(known.id, "LOGIN_FAILED", "staffUser", known.id, { ip });
      return Response.json({ error: "Invalid login ID or password" }, { status: 401 });
    }

    await db.staffUser.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    await createStaffSession(user);
    await audit(user.id, "LOGIN", "staffUser", user.id, { ip });

    return Response.json({ ok: true, role: user.role, name: user.name });
  } catch (e) {
    console.error("clients login", e);
    return Response.json({ error: "Login failed, please try again" }, { status: 500 });
  }
}
