import nodemailer from "nodemailer";
import { getSetting } from "./whatsapp";

/**
 * SMTP email sending for the automated B2B outreach (Phase 2).
 *
 * Credentials live in the Setting table and are pasted by the owner in
 * Admin → Settings → Email automation (Gmail address + 16-letter App
 * Password). The password is write-only: it never leaves the server in API
 * responses. Default transport is Gmail (smtp.gmail.com:465, TLS), but any
 * SMTP host works (host/port are configurable).
 */

export interface EmailSettings {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromName: string;
  configured: boolean;
}

const SMTP_KEYS = ["smtp_host", "smtp_port", "smtp_user", "smtp_pass", "smtp_from_name"] as const;

/** Read SMTP settings (password included — server-side only). */
export async function getEmailSettings(): Promise<EmailSettings> {
  const rows = await Promise.all(SMTP_KEYS.map((k) => getSetting(k)));
  const [host, port, user, pass, fromName] = rows;
  return {
    host: host?.trim() || "smtp.gmail.com",
    port: Number(port) || 465,
    user: user?.trim() || "",
    pass: pass ?? "",
    fromName: fromName?.trim() || "City Line Property",
    configured: Boolean(user?.trim() && pass),
  };
}

/** Non-secret projection safe to return to the admin panel. */
export function publicEmailSettings(s: EmailSettings) {
  return { host: s.host, port: s.port, user: s.user, fromName: s.fromName, configured: s.configured };
}

/** Split a drafted pitch ("Subject: ...\n\n<body>") into subject + body. */
export function splitSubjectBody(pitch: string): { subject: string; body: string } {
  const m = pitch.match(/^subject\s*:\s*(.+)$/im);
  if (!m) return { subject: "Office space for your team — City Line Property", body: pitch.trim() };
  const body = (pitch.slice(0, m.index ?? 0) + pitch.slice((m.index ?? 0) + m[0].length)).trim();
  return { subject: m[1].trim(), body };
}

export interface SendResult {
  ok: boolean;
  error?: string;
}

/** Send one plain-text email through the configured SMTP transport. */
export async function sendEmail(
  to: string,
  subject: string,
  body: string,
  override?: Partial<Pick<EmailSettings, "host" | "port" | "user" | "pass" | "fromName">>
): Promise<SendResult> {
  const s = await getEmailSettings();
  const cfg = { ...s, ...override };
  if (!cfg.user || !cfg.pass) {
    return { ok: false, error: "SMTP is not configured (Admin → Settings → Email automation)." };
  }
  try {
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.port === 465,
      auth: { user: cfg.user, pass: cfg.pass },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 25_000,
    });
    await transporter.sendMail({
      from: `"${cfg.fromName}" <${cfg.user}>`,
      to,
      subject,
      text: body,
    });
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("sendEmail failed", to, msg);
    return { ok: false, error: msg.slice(0, 300) };
  }
}

/** Sanity check used by the panel "Send test email" button. */
export async function sendTestEmail(to?: string): Promise<SendResult> {
  const s = await getEmailSettings();
  if (!s.configured) {
    return { ok: false, error: "Save your email address and App Password first." };
  }
  const target = to?.trim() || s.user;
  return sendEmail(
    target,
    "City Line Property — test email",
    [
      "This is a test email from your City Line Property admin panel.",
      "",
      "If you can read this, B2B email automation is ready:",
      "• B2B tab → 'Send email' / 'Send next batch' sends pitches from this address.",
      "• Auto-send (Settings → Email automation) emails new companies daily, 10AM Pakistan time, up to your daily limit.",
      "",
      "— City Line Property automation",
    ].join("\n")
  );
}
