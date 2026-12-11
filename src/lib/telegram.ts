import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications, settings } from "@/db/schema";

const CHAT_KEY = "telegram_chat_id";

export async function tg<T = unknown>(method: string, body: object = {}): Promise<T> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN fehlt");
  let res: Response | undefined;
  for (let attempt = 1; !res; attempt++) {
    try {
      res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e) {
      // Netzwerkfehler (z. B. ECONNRESET) kurz wiederholen
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }
  const json = await res.json();
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description ?? res.status}`);
  return json.result as T;
}

export async function getChatId() {
  const [row] = await db.select().from(settings).where(eq(settings.key, CHAT_KEY));
  return row?.value ?? null;
}

export async function setChatId(chatId: string) {
  await db.insert(settings).values({ key: CHAT_KEY, value: chatId }).onConflictDoUpdate({ target: settings.key, set: { value: chatId } });
}

/** Schickt eine Nachricht an die verknüpfte Chat-ID und protokolliert sie in notifications. */
export async function notify(kind: string, body: string) {
  const [n] = await db.insert(notifications).values({ channel: "telegram", kind, body }).returning();
  const chatId = await getChatId();
  if (!process.env.TELEGRAM_BOT_TOKEN || !chatId) {
    await db.update(notifications).set({ status: "skipped", error: "Telegram nicht eingerichtet" }).where(eq(notifications.id, n.id));
    return false;
  }
  try {
    await tg("sendMessage", { chat_id: chatId, text: body, link_preview_options: { is_disabled: true } });
    await db.update(notifications).set({ status: "sent", sentAt: new Date() }).where(eq(notifications.id, n.id));
    return true;
  } catch (e) {
    await db.update(notifications).set({ status: "failed", error: String(e) }).where(eq(notifications.id, n.id));
    throw e;
  }
}
