/**
 * Meta WhatsApp Cloud API — the OFFICIAL WhatsApp channel for owner alerts
 * (replaces the flaky CallMeBot bridge; zero ban risk, free tier).
 *
 * Owner setup (guided in Admin → Settings → WhatsApp Cloud API card):
 *   1. developers.facebook.com → Create App (type "Business") → add WhatsApp.
 *   2. API Setup shows a TEST phone number + "Phone number ID" — copy the ID.
 *   3. "To" list → add your own WhatsApp number → verify by OTP.
 *   4. Copy the access token (temporary 24h token works for the first test).
 *   5. Paste Phone number ID + token here → Save → Send test message.
 *   6. Make the token permanent later (System User token, never expires).
 *
 * Business-initiated messages outside a 24h "service window" need an
 * approved UTILITY template. Strategy:
 *   - If wa_template_name is set → send as template with the text as the
 *     single body parameter ({{1}}), reliable at 7AM every day.
 *   - Else → free-form text (works after the owner messages the bot once,
 *     window open for 24h; error 131047 maps to a friendly hint).
 *
 * The token is write-only (never returned by the API), like smtp_pass.
 */

import { getSetting } from "./whatsapp";

export interface WaCloudSettings {
  token: string;
  phoneNumberId: string;
  alertsTo: string;
  templateName: string;
  configured: boolean;
}

export async function getWaCloudSettings(): Promise<WaCloudSettings> {
  const [token, phoneNumberId, alertsTo, templateName] = await Promise.all([
    getSetting("wa_cloud_token"),
    getSetting("wa_phone_number_id"),
    getSetting("wa_alerts_to"),
    getSetting("wa_template_name"),
  ]);
  const t = token?.trim() ?? "";
  const pid = phoneNumberId?.trim() ?? "";
  const to = (alertsTo?.trim() ?? "").replace(/[^\d]/g, "");
  return {
    token: t,
    phoneNumberId: pid,
    alertsTo: to,
    templateName: templateName?.trim() ?? "",
    configured: Boolean(t && pid && to),
  };
}

/** Panel-safe projection — token never leaves the server. */
export function publicWaCloudSettings(s: WaCloudSettings) {
  return {
    configured: s.configured,
    phoneNumberId: s.phoneNumberId,
    alertsTo: s.alertsTo,
    templateName: s.templateName,
  };
}

export interface WaCloudResult {
  ok: boolean;
  error?: string;
  /** Raw Meta error code, when present (131047 = window closed, etc.). */
  code?: number;
}

const GRAPH = "https://graph.facebook.com/v21.0";

async function callMeta(
  phoneNumberId: string,
  payload: Record<string, unknown>,
  token: string
): Promise<WaCloudResult> {
  try {
    const res = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => null)) as
      | { error?: { message?: string; code?: number; error_subcode?: number; type?: string } }
      | null;
    if (res.ok && !data?.error) return { ok: true };
    const err = data?.error;
    return {
      ok: false,
      code: err?.code,
      error: friendlyMetaError(err?.code, err?.type, err?.message),
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

function friendlyMetaError(code?: number, type?: string, raw?: string): string {
  if (type === "OAuthException" || code === 190) {
    return "Meta says the token is wrong or expired. For a permanent fix use a System User token (Business Settings → System Users → Generate token, tick whatsapp_business_messaging).";
  }
  if (code === 131030 || code === 131032) {
    return "Meta does not know this recipient yet — in API Setup, add YOUR WhatsApp number under 'To' and verify it with the code Meta sends you.";
  }
  if (code === 131047) {
    return "The 24-hour reply window is closed. Send 'hi' to your test number once from your WhatsApp, or save an approved utility template name below (recommended for the 7AM report).";
  }
  if (code === 4 || code === 80007 || code === 130429) {
    return "Meta rate limit — wait a minute and try again.";
  }
  return raw ? `Meta: ${raw.slice(0, 200)}` : "Meta API error.";
}

/** Send one alert as a WhatsApp text/template message via the Cloud API. */
export async function sendWaCloud(
  message: string,
  override?: Partial<Pick<WaCloudSettings, "token" | "phoneNumberId" | "alertsTo" | "templateName">>
): Promise<WaCloudResult> {
  const s = await getWaCloudSettings();
  const token = override?.token?.trim() || s.token;
  const phoneNumberId = override?.phoneNumberId?.trim() || s.phoneNumberId;
  const to = (override?.alertsTo?.trim() || s.alertsTo).replace(/[^\d]/g, "");
  const templateName = override?.templateName?.trim() ?? s.templateName;

  if (!token || !phoneNumberId || !to) {
    return {
      ok: false,
      error:
        "WhatsApp Cloud API is not fully configured — need token, Phone number ID and your alert number (Settings → WhatsApp Cloud API).",
    };
  }

  if (templateName) {
    // Utility template with one body variable — reliable outside the 24h window.
    return callMeta(
      phoneNumberId,
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "template",
        template: {
          name: templateName,
          language: { code: "en_US" },
          components: [
            { type: "body", parameters: [{ type: "text", text: message.slice(0, 1000) }] },
          ],
        },
      },
      token
    );
  }

  return callMeta(
    phoneNumberId,
    {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { body: message.slice(0, 4000) },
    },
    token
  );
}
