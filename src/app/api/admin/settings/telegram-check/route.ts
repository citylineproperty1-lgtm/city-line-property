import { NextRequest, NextResponse } from "next/server";
import { guardAdmin } from "@/lib/auth";
import { getTelegramSettings, detectChatId, getBotInfo } from "@/lib/telegram";
import { setSetting } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/settings/telegram-check — read the bot's inbox
 * (getUpdates) and link the owner's chat automatically. Body { token? }
 * tests an unsaved token; without a body the saved token is used.
 */
export async function POST(req: NextRequest) {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    let token = (await getTelegramSettings()).token;
    try {
      const body = (await req.json()) as { token?: string };
      if (body?.token && body.token.trim()) token = body.token.trim();
    } catch {
      // no body — use the saved token
    }
    if (!token) {
      return NextResponse.json({ error: "Save your Telegram bot token first." }, { status: 400 });
    }

    const bot = await getBotInfo(token);
    if (!bot.ok) {
      return NextResponse.json({ error: bot.error ?? "Token check failed." }, { status: 400 });
    }
    const detect = await detectChatId(token);
    if (!detect.ok) {
      return NextResponse.json(
        { bot: { name: bot.name, username: bot.username }, error: detect.error },
        { status: 400 }
      );
    }
    if (!detect.chatId) {
      return NextResponse.json({ error: "No chat found in the bot inbox." }, { status: 400 });
    }
    await setSetting("telegram_chat_id", detect.chatId);
    return NextResponse.json({
      ok: true,
      chatId: detect.chatId,
      name: detect.name,
      bot: { name: bot.name, username: bot.username },
    });
  } catch (e) {
    console.error("POST /api/admin/settings/telegram-check", e);
    return NextResponse.json({ error: "Could not read the Telegram bot inbox." }, { status: 500 });
  }
}
