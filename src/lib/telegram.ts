/**
 * Telegram alerts — the official, free, reliable backup channel for owner
 * notifications (used when the CallMeBot WhatsApp bridge gives no reply).
 *
 * Owner setup (5 steps, in Admin → Settings → Telegram):
 *   1. Install Telegram, message @BotFather, send /newbot.
 *   2. BotFather replies with a bot TOKEN (looks like 123456:AAH...).
 *   3. Paste the token here → Save.
 *   4. Open the new bot in Telegram, press START, send any message.
 *   5. Press "Find my chat" (server reads getUpdates and stores the chat id).
 *
 * Only the official api.telegram.org endpoints are used — no unofficial
 * bridges, no ban risk. The token is write-only (never returned by the API).
 */

import { getSetting, setSetting } from "./whatsapp";

export interface TelegramSettings {
  token: string;
  chatId: string;
  /** Token saved. */
  configured: boolean;
  /** Chat id detected (owner pressed START on the bot). */
  chatFound: boolean;
}

export async function getTelegramSettings(): Promise<TelegramSettings> {
  const [token, chatId] = await Promise.all([
    getSetting("telegram_bot_token"),
    getSetting("telegram_chat_id"),
  ]);
  return {
    token: token?.trim() ?? "",
    chatId: chatId?.trim() ?? "",
    configured: Boolean(token?.trim()),
    chatFound: Boolean(chatId?.trim()),
  };
}

/** Panel-safe projection — the token never leaves the server. */
export function publicTelegramSettings(s: TelegramSettings) {
  return { configured: s.configured, chatFound: s.chatFound, chatId: s.chatId };
}

interface TgApiResponse {
  ok: boolean;
  description?: string;
  result?: unknown;
}

interface TgCallResult {
  ok: boolean;
  status: number;
  data?: TgApiResponse;
  error?: string;
}

async function tgCall(token: string, method: string, body: Record<string, unknown>): Promise<TgCallResult> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => null)) as TgApiResponse | null;
    if (!data) {
      return { ok: false, status: res.status, error: `Telegram answered HTTP ${res.status} (no JSON).` };
    }
    return {
      ok: res.ok && data.ok === true,
      status: res.status,
      data,
      error: data.ok ? undefined : data.description,
    };
  } catch (e) {
    return { ok: false, status: 0, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Map raw Telegram errors to short owner-friendly guidance. */
function friendlyTgError(r: TgCallResult): string {
  if (r.status === 401 || /unauthorized|not found/i.test(r.error ?? "")) {
    return "Telegram says this token is wrong (401). Copy the token from @BotFather again and save it.";
  }
  if (r.status === 429) return "Telegram rate limit — wait a minute and try again.";
  return r.error ? `Telegram: ${r.error}` : `Telegram HTTP ${r.status}.`;
}

/** Read the bot's recent inbox (getUpdates) and store the first chat id. */
export async function detectChatId(token: string): Promise<{
  ok: boolean;
  chatId?: string;
  name?: string;
  error?: string;
}> {
  const r = await tgCall(token, "getUpdates", {
    limit: 100,
    allowed_updates: ["message", "channel_post"],
  });
  if (!r.ok) return { ok: false, error: friendlyTgError(r) };

  const updates = (r.data?.result ?? []) as Array<{
    message?: { chat?: TgChat; text?: string };
    channel_post?: { chat?: TgChat };
  }>;

  for (const u of updates) {
    const chat = u.message?.chat ?? u.channel_post?.chat;
    if (chat?.id) {
      await setSetting("telegram_chat_id", String(chat.id));
      return { ok: true, chatId: String(chat.id), name: chat.first_name ?? chat.title ?? "" };
    }
  }
  return {
    ok: false,
    error:
      "Inbox is empty. Open YOUR bot in Telegram (the t.me/... link from BotFather), press START and send any message — then press Find my chat again.",
  };
}

interface TgChat {
  id?: number;
  type?: string;
  first_name?: string;
  title?: string;
}

/** Basic bot identity for the panel (name + username), via getMe. */
export async function getBotInfo(token: string): Promise<{ ok: boolean; name?: string; username?: string; error?: string }> {
  const r = await tgCall(token, "getMe", {});
  if (!r.ok) return { ok: false, error: friendlyTgError(r) };
  const me = (r.data?.result ?? {}) as { first_name?: string; username?: string };
  return { ok: true, name: me.first_name, username: me.username };
}

export interface TgSendResult {
  ok: boolean;
  error?: string;
}

/** Send one plain-text message to the linked chat. */
export async function sendTelegram(
  text: string,
  override?: { token?: string; chatId?: string }
): Promise<TgSendResult> {
  const s = await getTelegramSettings();
  const token = override?.token?.trim() || s.token;
  const chatId = override?.chatId?.trim() || s.chatId;
  if (!token) return { ok: false, error: "Telegram bot token is not saved yet (Settings → Telegram)." };
  if (!chatId) {
    return {
      ok: false,
      error: "No chat linked yet — send any message to your bot in Telegram, then press Find my chat.",
    };
  }
  const r = await tgCall(token, "sendMessage", { chat_id: chatId, text });
  if (!r.ok) return { ok: false, error: friendlyTgError(r) };
  return { ok: true };
}
