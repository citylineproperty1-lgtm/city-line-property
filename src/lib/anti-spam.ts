/**
 * Anti-spam protection for public lead forms.
 *
 * Three layers (cheap → strong):
 *  1. Honeypot  — a hidden field humans never see or fill. Bots that
 *     autofill every input reveal themselves instantly.
 *  2. Timing    — a human needs a moment to type name + phone. A POST
 *     that arrives less than ~0.8s after the form mounted is a script.
 *  3. Cloudflare Turnstile — invisible CAPTCHA (free). Active only when
 *     TURNSTILE_SECRET_KEY is configured in the environment; until then
 *     this layer silently passes so the site keeps working.
 *
 * Layer 1 + 2 work with ZERO configuration — they are always on.
 *
 * Bots that fail layers 1–2 get a fake "success" response so the spammer
 * learns nothing (standard anti-bot practice). Humans failing Turnstile
 * get a clear 400 with a retry message.
 */

/** Hidden-input field name the forms must include in the POST body. */
export const HONEYPOT_FIELD = "hp";

/** Minimum plausible human fill time in ms (form mount → submit). */
const MIN_HUMAN_MS = 800;

export interface SpamCheckResult {
  /** true = drop the submission silently (respond with fake success). */
  bot: boolean;
  /** Why the submission was flagged (for server logs). */
  reason?: string;
}

/**
 * Layers 1 + 2 — always-on, zero configuration.
 * `body` is the parsed JSON body of the lead POST.
 */
export function detectBotSubmission(body: Record<string, unknown>): SpamCheckResult {
  const hp = (body.hp ?? "").toString();
  if (hp.trim().length > 0) {
    return { bot: true, reason: "honeypot-filled" };
  }
  const elapsed = Number(body.elapsed);
  if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < MIN_HUMAN_MS) {
    return { bot: true, reason: `too-fast (${Math.round(elapsed)}ms)` };
  }
  return { bot: false };
}

export interface TurnstileResult {
  /** true = request may proceed. */
  ok: boolean;
  /** true when no secret is configured (dormant mode). */
  skipped: boolean;
}

/**
 * Layer 3 — Cloudflare Turnstile server-side verification.
 * Dormant (always ok) until TURNSTILE_SECRET_KEY is set in the env.
 */
export async function verifyTurnstile(
  token: unknown,
  ip?: string | null
): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    return { ok: true, skipped: true };
  }
  const response = (token ?? "").toString().trim();
  if (!response) {
    return { ok: false, skipped: false };
  }
  try {
    const payload = new URLSearchParams({ secret, response });
    if (ip) payload.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: payload.toString(),
      // Verification is a hard gate — keep it quick.
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { success?: boolean };
    return { ok: data.success === true, skipped: false };
  } catch (err) {
    // Fail-open on network hiccups: a lost verification should never
    // swallow a genuine lead — the honeypot + timing layers still protect.
    console.error("Turnstile siteverify failed (fail-open)", err);
    return { ok: true, skipped: false };
  }
}

/**
 * Convenience wrapper used by the lead APIs:
 *  1. honeypot + timing → bot
 *  2. Turnstile token → 400 when active and missing/invalid
 */
export async function screenLeadSubmission(
  body: Record<string, unknown>,
  ip?: string | null
): Promise<{ bot: boolean; turnstileOk: boolean; reason?: string }> {
  const spam = detectBotSubmission(body);
  if (spam.bot) {
    return { bot: true, turnstileOk: false, reason: spam.reason };
  }
  const ts = await verifyTurnstile(body.turnstileToken, ip);
  return { bot: false, turnstileOk: ts.ok, reason: ts.ok ? undefined : "turnstile-failed" };
}
