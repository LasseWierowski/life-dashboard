// Hintergrund-Jobs: Erinnerungen, Morgen-Briefing, Überfällig-Hinweis.
import { PgBoss } from "pg-boss";
import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import { db } from "../src/db";
import { events, reminders, tasks } from "../src/db/schema";
import { embedPending, expiringFiles, markExpiryReminded, markIndexError, ocrPending } from "../src/lib/knowledge";
import { nutritionDay, suggestions } from "../src/lib/nutrition";
import { overdueTasks, todayOverview } from "../src/lib/services";
import { notify } from "../src/lib/telegram";
import { bankSession, syncBank } from "../src/lib/bank";
import { berlinParts, fmtDay, fmtShort, fmtTime, TZ } from "../src/lib/time";

// `--dry` gibt Nachrichten nur aus, statt sie zu senden (zum Testen mit --run).
const dry = process.argv.includes("--dry");
const send = dry ? async (kind: string, body: string) => console.log(`[${kind}]\n${body}`) : notify;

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
  const lines = [`Guten Morgen! ${fmtDay(start)}`];
  lines.push("", evs.length ? "Termine:" : "Keine Termine heute.");
  for (const e of evs) lines.push(`• ${e.allDay ? "ganztägig" : fmtTime(e.startsAt)} ${e.title}`);
  const open = [...overdue, ...dueToday];
  lines.push("", open.length ? "Fällige Aufgaben:" : "Keine fälligen Aufgaben.");
  for (const t of open) lines.push(`• ${t.title}${t.dueAt && t.dueAt < start ? " (überfällig)" : ""}`);
  await send("briefing", lines.join("\n"));
}

async function overdueCheck() {
  const list = await overdueTasks();
  if (!list.length) return;
  const lines = [`${list.length} überfällige Aufgabe${list.length === 1 ? "" : "n"}:`];
  for (const t of list.slice(0, 15)) lines.push(`• ${t.title} (seit ${fmtShort(t.dueAt!)})`);
  if (list.length > 15) lines.push(`… und ${list.length - 15} weitere`);
  await send("overdue", lines.join("\n"));
}

// Ernährung: 14:00 Hinweis bei wenig geloggt, 20:00 Rest bis zum Ziel (nur wenn noch etwas offen ist).
const LOW_INTAKE_KCAL = 1000;

async function nutritionMidday() {
  if (isQuietHours()) return;
  const d = await nutritionDay();
  if (d.totals.kcal >= LOW_INTAKE_KCAL) return;
  const lines = [
    d.totals.kcal === 0 ? "Heute ist noch nichts geloggt." : `Bisher ${d.totals.kcal} kcal und ${Math.round(d.totals.protein)} g Protein geloggt.`,
    `Für dein Ziel fehlen noch ${d.remaining.kcal} kcal und ${Math.round(d.remaining.protein)} g Protein. Zeit für eine richtige Mahlzeit.`,
  ];
  const ideas = await suggestions(d.remaining, 2);
  if (ideas.length) lines.push("", "Idee: " + ideas.map((s) => `${s.label} (${s.kcal} kcal, ${Math.round(s.protein)} g P)`).join(" oder "));
  await send("nutrition", lines.join("\n"));
}

async function nutritionEvening() {
  if (isQuietHours()) return;
  const d = await nutritionDay();
  const openKcal = d.remaining.kcal >= 100;
  const openProtein = d.remaining.protein >= 10;
  if (!openKcal && !openProtein) return;
  const parts = [openKcal && `${d.remaining.kcal} kcal`, openProtein && `${Math.round(d.remaining.protein)} g Protein`].filter(Boolean);
  const lines = [`Heute noch offen: ${parts.join(" und ")}.`];
  const ideas = await suggestions(d.remaining, 2);
  if (ideas.length) lines.push("Passt z. B.: " + ideas.map((s) => `${s.label} (${s.kcal} kcal, ${Math.round(s.protein)} g P)`).join(" oder "));
  await send("nutrition", lines.join("\n"));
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
  const days = Math.ceil((new Date(s.validUntil).getTime() - Date.now()) / 86400_000);
  if (days === 7 || days === 1) await send("bank", `Die Bankfreigabe für ${s.aspsp} läuft in ${days} Tag${days === 1 ? "" : "en"} ab. Im Dashboard unter Finanzen → Bank neu verbinden.`);
  if (days <= 0) return;
  try {
    await syncBank("system");
  } catch (e) {
    console.error("Bank-Abruf:", e);
  }
}

const jobs: [string, string, () => Promise<void>][] = [
  ["bank-daily", "45 7 * * *", bankDaily],
  ["reminders-tick", "* * * * *", sendDueReminders],
  ["morning-briefing", "30 7 * * *", morningBriefing],
  ["overdue-check", "0 18 * * *", overdueCheck],
  ["nutrition-midday", "0 14 * * *", nutritionMidday],
  ["nutrition-evening", "0 20 * * *", nutritionEvening],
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
console.log(`Worker läuft (${jobs.map((j) => `${j[0]} "${j[1]}"`).join(", ")}, ${TZ}). Telegram ${process.env.TELEGRAM_BOT_TOKEN ? "aktiv" : "nicht konfiguriert"}, Mistral ${process.env.MISTRAL_API_KEY ? "aktiv" : "nicht konfiguriert"}.`);

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, async () => {
    await boss.stop({ graceful: true, timeout: 10_000 });
    process.exit(0);
  });
}
