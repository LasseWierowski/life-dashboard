// Telegram einrichten: `link` verknüpft deinen Chat per Einmal-Link, `test` schickt eine Testnachricht.
import { randomBytes } from "node:crypto";
import { getChatId, notify, setChatId, tg } from "../src/lib/telegram";

type Update = { update_id: number; message?: { text?: string; chat: { id: number; type: string } } };

const cmd = process.argv[2];

if (cmd === "link") {
  const me = await tg<{ username: string }>("getMe");
  const code = randomBytes(9).toString("base64url");
  console.log(`\nÖffne diesen Link auf dem Handy und tippe in Telegram auf "Starten":\n\n  https://t.me/${me.username}?start=${code}\n\nWarte bis zu 10 Minuten …`);
  let offset = 0;
  const deadline = Date.now() + 10 * 60_000;
  let chatId: string | null = null;
  while (!chatId && Date.now() < deadline) {
    const updates = await tg<Update[]>("getUpdates", { offset, timeout: 25, allowed_updates: ["message"] });
    for (const u of updates) {
      offset = u.update_id + 1;
      const m = u.message;
      if (m?.chat.type === "private" && m.text?.trim() === `/start ${code}`) chatId = String(m.chat.id);
    }
  }
  await tg("getUpdates", { offset, timeout: 0 });
  if (!chatId) {
    console.error("Kein passender /start empfangen. Bitte erneut versuchen.");
    process.exit(1);
  }
  await setChatId(chatId);
  await notify("test", "Verbunden. Ab jetzt bekommst du hier Erinnerungen und dein Morgen-Briefing vom Life Dashboard.");
  console.log("Verknüpft und Testnachricht gesendet.");
} else if (cmd === "test") {
  await notify("test", "Testnachricht vom Life Dashboard.");
  console.log("Gesendet.");
} else if (cmd === "status") {
  console.log(`Token: ${process.env.TELEGRAM_BOT_TOKEN ? "gesetzt" : "fehlt"}, Chat: ${(await getChatId()) ? "verknüpft" : "nicht verknüpft"}`);
} else {
  console.error("Aufruf: telegram link | test | status");
  process.exit(1);
}
process.exit(0);
