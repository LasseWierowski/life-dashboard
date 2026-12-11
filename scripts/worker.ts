// Hintergrund-Jobs: Erinnerungen, Morgen-Briefing, Überfällig-Hinweis.
import { PgBoss } from "pg-boss";
import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import { db } from "../src/db";
import { events, reminders, tasks } from "../src/db/schema";
import { overdueTasks, todayOverview } from "../src/lib/services";
import { notify } from "../src/lib/telegram";
import { berlinParts, fmtDay, fmtShort, fmtTime, TZ } from "../src/lib/time";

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
    if (text) await notify("reminder", text);
    await db.update(reminders).set({ sentAt: new Date() }).where(eq(reminders.id, r.id));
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
  await notify("briefing", lines.join("\n"));
}

async function overdueCheck() {
  const list = await overdueTasks();
  if (!list.length) return;
  const lines = [`${list.length} überfällige Aufgabe${list.length === 1 ? "" : "n"}:`];
  for (const t of list.slice(0, 15)) lines.push(`• ${t.title} (seit ${fmtShort(t.dueAt!)})`);
  if (list.length > 15) lines.push(`… und ${list.length - 15} weitere`);
  await notify("overdue", lines.join("\n"));
}

const jobs: [string, string, () => Promise<void>][] = [
  ["reminders-tick", "* * * * *", sendDueReminders],
  ["morning-briefing", "30 7 * * *", morningBriefing],
  ["overdue-check", "0 18 * * *", overdueCheck],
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
console.log(`Worker läuft (${jobs.map((j) => `${j[0]} "${j[1]}"`).join(", ")}, ${TZ}). Telegram ${process.env.TELEGRAM_BOT_TOKEN ? "aktiv" : "nicht konfiguriert"}.`);

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, async () => {
    await boss.stop({ graceful: true, timeout: 10_000 });
    process.exit(0);
  });
}
