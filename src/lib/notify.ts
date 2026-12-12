/**
 * Unified owner-notification across every configured channel:
 *   1. WhatsApp webhook bridge (CallMeBot {MESSAGE} GET template, or any
 *      JSON POST gateway such as Make.com / n8n / Zapier).
 *   2. Telegram bot (official API — backup channel when the WhatsApp bridge
 *      is unavailable).
 *
 * When both are configured the message goes out on BOTH channels. `status`
 * is SENT when at least one channel accepted the message, FAILED when every
 * configured channel rejected it, SKIPPED when nothing is configured.
 */

import { getSetting } from "./whatsapp";
import { getTelegramSettings, sendTelegram } from "./telegram";
import { getWaCloudSettings, sendWaCloud } from "./wa-cloud";

export type NotifyStatus = "SENT" | "FAILED" | "SKIPPED";

export interface NotifyChannelResult {
  channel: "whatsapp" | "wa_cloud" | "telegram";
  ok: boolean;
  note?: string;
}

export interface NotifyResult {
  status: NotifyStatus;
  channels: NotifyChannelResult[];
}

async function pushWebhookBridge(
  url: string,
  message: string,
  type: string
): Promise<{ ok: boolean; note: string }> {
  try {
    if (url.includes("{MESSAGE}")) {
      const target = url.replaceAll("{MESSAGE}", encodeURIComponent(message));
      const res = await fetch(target, { method: "GET", signal: AbortSignal.timeout(10_000) });
      return { ok: res.ok, note: `HTTP ${res.status}` };
    }
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, timestamp: new Date().toISOString(), message }),
      signal: AbortSignal.timeout(10_000),
    });
    return { ok: res.ok, note: `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, note: err instanceof Error ? err.message : "webhook error" };
  }
}

/** Send one message to every configured owner channel (webhook + Cloud API + Telegram). */
export async function notifyOwner(message: string, type = "notice"): Promise<NotifyResult> {
  const [url, waCloud, tg] = await Promise.all([
    getSetting("webhook_url"),
    getWaCloudSettings(),
    getTelegramSettings(),
  ]);
  const channels: NotifyChannelResult[] = [];

  if (url.trim()) {
    const r = await pushWebhookBridge(url.trim(), message, type);
    channels.push({ channel: "whatsapp", ok: r.ok, note: r.note });
  }
  if (waCloud.configured) {
    const r = await sendWaCloud(message);
    channels.push({ channel: "wa_cloud", ok: r.ok, note: r.error });
  }
  if (tg.configured && tg.chatFound) {
    const r = await sendTelegram(message);
    channels.push({ channel: "telegram", ok: r.ok, note: r.error });
  }

  const attempted = channels.length > 0;
  const okAny = channels.some((c) => c.ok);
  return { status: !attempted ? "SKIPPED" : okAny ? "SENT" : "FAILED", channels };
}
