// Hintergrund-Jobs: Erinnerungen, Morgen-Briefing, Überfällig-Hinweis.
import { PgBoss } from "pg-boss";
import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import { db } from "../src/db";
import { events, reminders, tasks } from "../src/db/schema";
import { embedPending, expiringFiles, markExpiryReminded, markIndexError, ocrPending } from "../src/lib/knowledge";
import { aiText } from "../src/lib/agent";
import { flushAlerts, runAlerts } from "../src/lib/alerts";
import { pollTelegram } from "../src/lib/bot";
import { briefingExtras, coachCheck, COACH_KINDS, getCoach, monthlyReview, weeklyReview, weighReminder } from "../src/lib/coach";
import { fmtHabit, habitsDue, habitsToday } from "../src/lib/fitness";
import { currentMonth, shiftMonth } from "../src/lib/finance";
import { listWatch, refreshQuotes } from "../src/lib/money";
import { overdueTasks, todayOverview } from "../src/lib/services";
import { getSettings, salutationName } from "../src/lib/settings";
import { type Buttons, lastNotified, notify, sentToday } from "../src/lib/telegram";
import { bankSession, syncBank } from "../src/lib/bank";
import { berlinDay, berlinParts, fmtDay, fmtShort, fmtTime, TZ } from "../src/lib/time";

// `--dry` gibt Nachrichten nur aus, statt sie zu senden (zum Testen mit --run).
const dry = process.argv.includes("--dry");
const send = dry ? async (kind: string, body: string, buttons?: Buttons) => console.log(`[${kind}]\n${body}${buttons?.length ? `\n${buttons.flat().map((b) => `[${b.text}]`).join(" ")}` : ""}`) : notify;

const isQuietHours = (d = new Date()) => {
  const h = berlinParts(d).hour;
  return h >= 22 || h < 7;
};

async function sendDueReminders() {
  const due = await db.select().from(reminders).where(and(isNull(reminders.sentAt), lte(reminders.remindAt, new Date())));
  if (!due.length) return;
  const quiet = isQuietHours();
  const ids = (type: string) => due.filter((r) => r.targetType === type && r.targetId).map((r) => r.targetId!);
  const eventIds = ids("event");
  const taskIds = ids("task");
  const eventMap = new Map((eventIds.length ? await db.select().from(events).where(inArray(events.id, eventIds)) : []).map((e) => [e.id, e]));
  const taskMap = new Map((taskIds.length ? await db.select().from(tasks).where(inArray(tasks.id, taskIds)) : []).map((t) => [t.id, t]));

  for (const r of due) {
    // Ruhezeit: nur Termin-Erinnerungen gehen raus, der Rest wartet bis 07:00.
    if (quiet && r.targetType !== "event") continue;
    let text: string | null = r.message;
    if (r.targetType === "event") {
      const e = eventMap.get(r.targetId!);
      if (e) text = `Termin: ${e.title}\n${e.allDay ? fmtDay(e.startsAt) : `${fmtDay(e.startsAt)}, ${fmtTime(e.startsAt)} Uhr`}${e.location ? `\n${e.location}` : ""}${r.message ? `\n${r.message}` : ""}`;
    } else if (r.targetType === "task") {
      const t = taskMap.get(r.targetId!);
      if (t && t.status !== "open") text = null;
      else if (t) text = `Erinnerung: ${t.title}${t.dueAt ? `\nfällig ${fmtShort(t.dueAt)}` : ""}${r.message ? `\n${r.message}` : ""}`;
    }
    if (text) await send("reminder", text);
    if (!dry) await db.update(reminders).set({ sentAt: new Date() }).where(eq(reminders.id, r.id));
  }
}

async function morningBriefing() {
  const { start, events: evs, dueToday, overdue } = await todayOverview();
  const name = await salutationName();
  const lines = [`Guten Morgen${name ? `, ${name}` : ""}! ${fmtDay(start)}`];
  lines.push("", evs.length ? "Termine:" : "Keine Termine heute.");
  for (const e of evs) lines.push(`• ${e.allDay ? "ganztägig" : fmtTime(e.startsAt)} ${e.title}`);
  const open = [...overdue, ...dueToday];
  lines.push("", open.length ? "Fällige Aufgaben:" : "Keine fälligen Aufgaben.");
  for (const t of open) lines.push(`• ${t.title}${t.dueAt && t.dueAt < start ? " (überfällig)" : ""}`);
  lines.push("", ...(await briefingExtras()));
  const habits = await habitsToday();
  const buttons = habits.filter((h) => !h.done).slice(0, 4).map((h) => [{ text: h.unit ? `${h.name} +${String(h.step).replace(".", ",")} ${h.unit}` : `${h.name} ✓`, data: `h:${h.id}` }]);
  await send("briefing", lines.join("\n"), buttons);
}

// Gewohnheiten mit Erinnerungszeit: ab dieser Uhrzeit alle 30 Minuten nachfassen, bis sie abgehakt sind.
const NAG_EVERY_MIN = 30;

async function habitNag() {
  if (isQuietHours()) return;
  const since = berlinDay().start;
  const name = await salutationName();
  for (const h of await habitsDue()) {
    const kind = `habit:${h.id}`;
    const last = dry ? null : await lastNotified(kind, since);
    if (last && Date.now() - last.getTime() < NAG_EVERY_MIN * 60_000) continue;
    const open = h.lateMin >= 60 ? `seit ${Math.floor(h.lateMin / 60)} h ${h.lateMin % 60} min offen` : `seit ${h.lateMin} min offen`;
    const state = h.unit ? `${fmtHabit(h, h.value)}, ${open}` : open;
    const step = String(h.step).replace(".", ",");
    await send(kind, `${name ? `Hey ${name}, ` : ""}${h.name} war um ${h.remindAt} Uhr dran – ${state}.`, [[{ text: h.unit ? `${h.name} +${step} ${h.unit}` : `${h.name} ✓`, data: `h:${h.id}` }]]);
  }
}

async function overdueCheck() {
  const list = await overdueTasks();
  if (!list.length) return;
  const name = await salutationName();
  const lines = [`${name ? `${name}, du hast ` : ""}${list.length} überfällige Aufgabe${list.length === 1 ? "" : "n"}:`];
  for (const t of list.slice(0, 15)) lines.push(`• ${t.title} (seit ${fmtShort(t.dueAt!)})`);
  if (list.length > 15) lines.push(`… und ${list.length - 15} weitere`);
  await send("overdue", lines.join("\n"));
}

// Kalorien-Coach: meldet sich nur, wenn Lasse hinter der Soll-Kurve liegt. Höchstens maxPerDay Nachrichten.
async function coachSend(final: boolean) {
  if (isQuietHours()) return;
  const c = await getCoach();
  if ((await sentToday(COACH_KINDS, berlinDay().start)) >= c.maxPerDay) return;
  const msg = await coachCheck(final);
  if (msg) await send("coach", msg.text, msg.buttons);
}

async function weighMorning() {
  const text = await weighReminder();
  if (text) await send("weigh", text);
}

async function weekly() {
  if (!(await getSettings()).weeklyReview) return;
  const r = await weeklyReview();
  const tip = await aiText(`Hier ist mein Wochenrückblick. Gib mir genau einen konkreten, kurzen Tipp (max. 2 Sätze) für nächste Woche:\n\n${r.text}`);
  await send("weekly", tip ? `${r.text}\n\nTipp: ${tip}` : r.text, r.buttons);
}

// Am Monatsersten der Rückblick auf den Monat davor.
async function monthly() {
  if (!(await getSettings()).monthlyReview) return;
  const r = await monthlyReview(shiftMonth(currentMonth(), -1));
  const name = await salutationName();
  await send("monthly", name ? `Hey ${name}.\n\n${r.text}` : r.text);
}

async function alertsTick() {
  const res = await runAlerts(send);
  if (res.errors.length) console.error("Alerts:", res.errors.join("; "));
}

async function stocksTick() {
  if ((await listWatch()).length) await refreshQuotes();
}

// Wissen: OCR für Bilder/Scans und Embeddings nachziehen (nur mit MISTRAL_API_KEY).
async function knowledgeIndex() {
  try {
    for (let i = 0; i < 3 && (await ocrPending()); i++);
    for (let i = 0; i < 10 && (await embedPending(64)) === 64; i++);
  } catch (e) {
    console.error("Indexierung:", e);
    await markIndexError((e as Error).message.slice(0, 300));
  }
}

async function fileExpiry() {
  const due = (await expiringFiles(30)).filter((f) => !f.expiryRemindedAt);
  if (!due.length) return;
  const fmt = (d: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d));
  const lines = [due.length === 1 ? "Ein Dokument läuft bald ab:" : `${due.length} Dokumente laufen bald ab:`];
  for (const f of due) lines.push(`• ${f.name} – ${fmt(f.expiresAt!)}`);
  await send("expiry", lines.join("\n"));
  if (!dry) await markExpiryReminded(due.map((f) => f.id));
}

// Finanzen: Umsätze morgens von der Bank holen, 7 und 1 Tag vor Ablauf der Freigabe erinnern.
async function bankDaily() {
  const s = await bankSession();
  if (!s) return;
  if (new Date(s.validUntil).getTime() <= Date.now()) return; // Ablauf-Hinweis kommt über die Alert-Regel bank_consent
  try {
    await syncBank("system");
  } catch (e) {
    console.error("Bank-Abruf:", e);
  }
}

const jobs: [string, string, () => Promise<void>][] = [
  ["bank-daily", "45 7 * * *", bankDaily],
  ["reminders-tick", "* * * * *", sendDueReminders],
  ["habit-nag", "* * * * *", habitNag],
  ["morning-briefing", "30 7 * * *", morningBriefing],
  ["overdue-check", "0 18 * * *", overdueCheck],
  ["coach-11", "0 11 * * *", () => coachSend(false)],
  ["coach-15", "0 15 * * *", () => coachSend(false)],
  ["coach-19", "0 19 * * *", () => coachSend(false)],
  ["coach-2115", "15 21 * * *", () => coachSend(true)],
  ["weigh-reminder", "45 7 * * *", weighMorning],
  ["weekly-review", "0 18 * * 0", weekly],
  ["monthly-review", "0 9 1 * *", monthly],
  ["alerts-tick", "5 * * * *", alertsTick],
  ["stocks-tick", "50 * * * 1-5", stocksTick],
  ["knowledge-index", "* * * * *", knowledgeIndex],
  ["file-expiry", "0 9 * * *", fileExpiry],
];

// Einmalig ausführen, z. B. `node scripts/worker.mjs --run morning-briefing`
const runOnce = process.argv.indexOf("--run");
if (runOnce > -1) {
  const job = jobs.find((j) => j[0] === process.argv[runOnce + 1]);
  if (!job) throw new Error(`Unbekannter Job. Möglich: ${jobs.map((j) => j[0]).join(", ")}`);
  await job[2]();
  process.exit(0);
}

const boss = new PgBoss(process.env.DATABASE_URL!);
boss.on("error", (e) => console.error("pg-boss:", e));
await boss.start();
for (const [name, cron, fn] of jobs) {
  await boss.createQueue(name);
  await boss.schedule(name, cron, null, { tz: TZ });
  await boss.work(name, async () => {
    await fn();
  });
}
// Telegram-Befehle und Buttons (Long-Polling). Aus mit TELEGRAM_POLLING=off.
const poller = new AbortController();
if (process.env.TELEGRAM_POLLING !== "off") pollTelegram(poller.signal).catch((e) => console.error("Telegram-Polling beendet:", e));
// Um 7 Uhr wartende Alerts aus der Nacht nachschicken
setInterval(() => {
  if (!isQuietHours()) flushAlerts(send).catch((e) => console.error("Alerts nachsenden:", e));
}, 10 * 60_000);

console.log(`Worker läuft (${jobs.map((j) => `${j[0]} "${j[1]}"`).join(", ")}, ${TZ}). Telegram ${process.env.TELEGRAM_BOT_TOKEN ? "aktiv" : "nicht konfiguriert"}, Mistral ${process.env.MISTRAL_API_KEY ? "aktiv" : "nicht konfiguriert"}, KI-Agent ${process.env.ANTHROPIC_API_KEY ? "Claude" : process.env.MISTRAL_API_KEY ? "Mistral" : "aus"}.`);

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, async () => {
    poller.abort();
    await boss.stop({ graceful: true, timeout: 10_000 });
    process.exit(0);
  });
}
