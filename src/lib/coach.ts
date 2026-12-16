// Kalorien-Coach: Soll-Kurve über den Tag, Hinweise nur bei Rückstand, Wiegen, Briefing, Wochenrückblick.
import { and, asc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { habitLogs, habits, mealLogs, settings, tasks, weights, workoutSets, workouts } from "@/db/schema";
import { habitsToday, nextWorkoutType, trainingStats, WORKOUT_LABEL, WORKOUT_TYPES, type WorkoutType } from "./fitness";
import * as fin from "./finance";
import { getTarget, getWeightPlan, nutritionDay, proteinStreak, type Suggestion, suggestions, weightHistory } from "./nutrition";
import type { Actor } from "./services";
import { audit } from "./services";
import type { Buttons } from "./telegram";
import { berlinDay, berlinParts, dayKey } from "./time";

export type CoachSettings = { enabled: boolean; maxPerDay: number; margin: number; pausedUntil: string | null; weighDays: number[] };
const DEFAULTS: CoachSettings = { enabled: true, maxPerDay: 6, margin: 300, pausedUntil: null, weighDays: [1, 3, 5] };
const KEY = "coach";
export const COACH_KINDS = ["coach", "nutrition", "weigh"];

export async function getCoach(): Promise<CoachSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY));
  return row ? { ...DEFAULTS, ...JSON.parse(row.value) } : DEFAULTS;
}

export async function setCoach(actor: Actor, patch: Partial<CoachSettings>) {
  const value = JSON.stringify({ ...(await getCoach()), ...patch });
  await db.insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  await audit(actor, "set", "coach", null, patch);
  return getCoach();
}

/** Pausiert den Coach bis zum Ende des Tages (oder `hours` Stunden). */
export async function pauseCoach(actor: Actor, hours?: number) {
  const until = hours ? new Date(Date.now() + hours * 3600_000) : berlinDay().end;
  await setCoach(actor, { pausedUntil: until.toISOString() });
  return until;
}

export const isPaused = (c: CoachSettings, now = new Date()) => !c.enabled || (c.pausedUntil != null && new Date(c.pausedUntil) > now);

// Soll-Kurve: Anteil des Tagesziels, der bis zu einer Uhrzeit gegessen sein sollte.
const CURVE: [number, number][] = [
  [8, 0],
  [11, 0.25],
  [15, 0.55],
  [19, 0.8],
  [21.5, 1],
];

export function expectedShare(now = new Date()) {
  const p = berlinParts(now);
  const h = p.hour + p.minute / 60;
  if (h <= CURVE[0][0]) return 0;
  for (let i = 1; i < CURVE.length; i++) {
    const [h1, s1] = CURVE[i];
    const [h0, s0] = CURVE[i - 1];
    if (h <= h1) return s0 + ((h - h0) / (h1 - h0)) * (s1 - s0);
  }
  return 1;
}

export async function coachStatus(now = new Date()) {
  const day = await nutritionDay(dayKey(now));
  const share = expectedShare(now);
  const expected = Math.round(day.target.kcal * share);
  const behind = Math.max(0, expected - day.totals.kcal);
  const proteinExpected = Math.round(day.target.protein * share);
  return { day, share, expected, behind, proteinBehind: Math.max(0, proteinExpected - Math.round(day.totals.protein)) };
}

export const suggestionButtons = (list: Suggestion[]): Buttons =>
  list.map((s) => [{ text: `+ ${s.label.slice(0, 28)} (${s.kcal} kcal)`, data: s.kind === "recipe" ? `m:r:${s.id}:1` : `m:f:${s.id}:${parseInt(s.amount)}` }]);

const fmtN = (n: number) => new Intl.NumberFormat("de-DE").format(Math.round(n));

/**
 * Prüfung zu einer festen Uhrzeit. Liefert eine Nachricht nur, wenn Lasse hinter der Soll-Kurve
 * liegt (bzw. abends mehr als `margin` kcal offen sind). Sonst null.
 */
export async function coachCheck(final = false, now = new Date()): Promise<{ text: string; buttons: Buttons } | null> {
  const c = await getCoach();
  if (isPaused(c, now)) return null;
  const s = await coachStatus(now);
  const { day } = s;
  const open = day.remaining.kcal;
  if (final ? open < c.margin : s.behind < c.margin) return null;
  const ideas = await suggestions(day.remaining, 3);
  const lines: string[] = [];
  if (day.totals.kcal === 0) lines.push(final ? "Heute ist noch gar nichts eingetragen." : "Noch nichts geloggt heute. Zeit für eine richtige Mahlzeit.");
  else if (final) lines.push(`Heute fehlen noch ${fmtN(open)} kcal und ${Math.round(day.remaining.protein)} g Protein.`);
  else lines.push(`Du liegst ${fmtN(s.behind)} kcal hinter dem Plan (${fmtN(day.totals.kcal)} von ${fmtN(s.expected)} kcal bis jetzt).`);
  if (!final && day.totals.kcal > 0) lines.push(`Noch offen bis heute Abend: ${fmtN(open)} kcal, ${Math.round(day.remaining.protein)} g Protein.`);
  if (final && open > 700) lines.push("Ein Shake mit Milch, Haferflocken und Erdnussbutter bringt schnell 700 bis 900 kcal.");
  if (ideas.length) lines.push("", "Ein Tipp aufs Essen trägt es direkt ein:");
  const buttons = suggestionButtons(ideas);
  buttons.push([{ text: "Heute Ruhe", data: "c:pause" }]);
  return { text: lines.join("\n"), buttons };
}

export async function weighReminder(now = new Date()) {
  const c = await getCoach();
  if (isPaused(c, now) || !c.weighDays.includes(berlinParts(now).weekday)) return null;
  const [row] = await db.select().from(weights).where(eq(weights.date, dayKey(now)));
  if (row) return null;
  return "Guten Morgen! Kurz auf die Waage? Schick mir einfach die Zahl, z. B. 72,4";
}

/** Tage in Folge mit mindestens 95 % des Kalorienziels (heute zählt, sobald erreicht). */
export async function kcalStreak(now = new Date()) {
  const since = berlinDay(now, -120).start;
  const d = sql<string>`to_char(${mealLogs.eatenAt} at time zone 'Europe/Berlin', 'YYYY-MM-DD')`;
  const rows = await db.select({ day: d, kcal: sql<number>`sum(${mealLogs.kcal})`.mapWith(Number) }).from(mealLogs).where(gte(mealLogs.eatenAt, since)).groupBy(d);
  const target = (await getTarget()).kcal;
  const byDay = new Map(rows.map((r) => [r.day, r.kcal]));
  const met = (k: string) => (byDay.get(k) ?? 0) >= target * 0.95;
  let streak = 0;
  let off = met(dayKey(now)) ? 0 : -1;
  while (off > -121 && met(dayKey(berlinDay(now, off).start))) {
    streak++;
    off--;
  }
  return streak;
}

/** Zusatzzeilen für das Morgen-Briefing: gestern, Serie, Gewicht, Training, Gewohnheiten. */
export async function briefingExtras(now = new Date()) {
  const yesterday = dayKey(berlinDay(now, -1).start);
  const [y, pStreak, kStreak, w, next, stats] = await Promise.all([nutritionDay(yesterday), proteinStreak(now), kcalStreak(now), weightHistory(60), nextWorkoutType(), trainingStats(7)]);
  const lines: string[] = [];
  if (y.totals.kcal > 0) {
    const pct = Math.round((y.totals.kcal / y.target.kcal) * 100);
    lines.push(`Gestern: ${fmtN(y.totals.kcal)} kcal (${pct} %), ${Math.round(y.totals.protein)} g Protein.${pct >= 95 ? " Stark!" : ""}`);
  } else lines.push("Gestern wurde nichts geloggt.");
  if (kStreak > 1 || pStreak > 1) lines.push(`Serie: ${kStreak} Tage Kalorienziel, ${pStreak} Tage Proteinziel.`);
  if (w.latest) lines.push(`Gewicht: ${String(w.latest.kg).replace(".", ",")} kg${w.deltaToPlan != null ? ` (${w.deltaToPlan >= 0 ? "+" : ""}${String(w.deltaToPlan).replace(".", ",")} kg zum Plan)` : ""}, Ziel ${w.plan.goalKg} kg.`);
  lines.push(`Training: als Nächstes ${WORKOUT_LABEL[next]}. Diese Woche ${stats.thisWeek}×.`);
  const target = (await getTarget()).kcal;
  lines.push(`Ziel heute: ${fmtN(target)} kcal. Bis 11 Uhr ein Viertel davon.`);
  return lines;
}

/** Sonntags-Rückblick über die letzten 7 Tage. */
export async function weeklyReview(now = new Date()) {
  const from = berlinDay(now, -6).start;
  const to = berlinDay(now).end;
  const d = sql<string>`to_char(${mealLogs.eatenAt} at time zone 'Europe/Berlin', 'YYYY-MM-DD')`;
  const [rows, target, w, stats, habits, overview] = await Promise.all([
    db
      .select({ day: d, kcal: sql<number>`sum(${mealLogs.kcal})`.mapWith(Number), protein: sql<number>`sum(${mealLogs.protein})`.mapWith(Number) })
      .from(mealLogs)
      .where(and(gte(mealLogs.eatenAt, from), lt(mealLogs.eatenAt, to)))
      .groupBy(d),
    getTarget(),
    weightHistory(30),
    trainingStats(7),
    habitsToday(now),
    fin.monthOverview(),
  ]);
  const days = rows.length;
  const avgK = days ? rows.reduce((s, r) => s + r.kcal, 0) / 7 : 0;
  const avgP = days ? rows.reduce((s, r) => s + r.protein, 0) / 7 : 0;
  const kHit = rows.filter((r) => r.kcal >= target.kcal * 0.95).length;
  const pHit = rows.filter((r) => r.protein >= target.protein).length;
  const weekAgo = w.entries.filter((e) => e.date <= dayKey(berlinDay(now, -6).start)).at(-1);
  const lines = ["Wochenrückblick", ""];
  lines.push(`Essen: im Schnitt ${fmtN(avgK)} kcal und ${Math.round(avgP)} g Protein pro Tag (Ziel ${fmtN(target.kcal)} / ${target.protein} g).`);
  lines.push(`Kalorienziel an ${kHit} von 7 Tagen, Proteinziel an ${pHit} von 7 Tagen. ${days < 7 ? `${7 - days} Tage ohne Eintrag.` : ""}`.trim());
  if (w.latest) {
    const delta = weekAgo ? Math.round((w.latest.kg - weekAgo.kg) * 10) / 10 : null;
    lines.push(`Gewicht: ${String(w.latest.kg).replace(".", ",")} kg${delta != null ? ` (${delta >= 0 ? "+" : ""}${String(delta).replace(".", ",")} kg zur Vorwoche)` : ""}. Plan heute: ${String(w.plannedToday).replace(".", ",")} kg.`);
  }
  lines.push(`Training: ${stats.thisWeek} Einheiten (Push ${stats.byType.push}, Pull ${stats.byType.pull}, Legs ${stats.byType.legs}).`);
  if (habits.length) lines.push(`Gewohnheiten: ${habits.map((h) => `${h.name} ${h.week.filter((x) => x.met).length}/7`).join(", ")}.`);
  const variable = overview.budgets.filter((b) => b.kind === "expense" && b.monthly > 0 && b.mode === "percent");
  const over = variable.filter((b) => b.actual > b.monthly);
  lines.push(
    `Geld diesen Monat: ${fmtN(overview.outflow)} € raus, ${fmtN(overview.savedActual)} € gespart.${over.length ? ` Über Budget: ${over.map((b) => b.name).join(", ")}.` : " Alle Budgets im Rahmen."}`,
  );
  const verdict = kHit >= 5 ? "Richtig gute Woche. Genau so weiter." : kHit >= 3 ? "Solide, aber da geht noch was. Plan die Woche jetzt kurz durch." : "Diese Woche war zu wenig. Ein fester Plan hilft: tipp unten auf Wochenplan.";
  lines.push("", verdict);
  const stats7 = { avgK: Math.round(avgK), avgP: Math.round(avgP), kHit, pHit, workouts: stats.thisWeek };
  const buttons: Buttons = [[{ text: "Wochenplan erstellen", data: "w:plan" }], [{ text: "Einkaufsliste daraus", data: "w:shop" }]];
  return { text: lines.join("\n"), buttons, stats: stats7 };
}

/**
 * Monatsrückblick: Essen, Gewicht, Training, Gewohnheiten, Geld und Aufgaben
 * für einen Monat als "YYYY-MM". Gibt Zahlen für die Seite und einen Text für Telegram.
 */
export async function monthlyReview(month: string) {
  const { from, to } = fin.monthRange(month);
  const fromD = new Date(`${from}T00:00:00+01:00`);
  const toD = new Date(`${to}T00:00:00+01:00`);
  const d = sql<string>`to_char(${mealLogs.eatenAt} at time zone 'Europe/Berlin', 'YYYY-MM-DD')`;
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

  const [meals, target, weightRows, plan, workoutRows, habitRows, habitList, overview, taskRows] = await Promise.all([
    db
      .select({ day: d, kcal: sql<number>`sum(${mealLogs.kcal})`.mapWith(Number), protein: sql<number>`sum(${mealLogs.protein})`.mapWith(Number) })
      .from(mealLogs)
      .where(and(gte(mealLogs.eatenAt, fromD), lt(mealLogs.eatenAt, toD)))
      .groupBy(d),
    getTarget(),
    db.select({ date: weights.date, kg: weights.kg }).from(weights).where(and(gte(weights.date, from), lt(weights.date, to))).orderBy(asc(weights.date)),
    getWeightPlan(),
    db
      .select({ type: workouts.type, volume: sql<number>`coalesce(sum(${workoutSets.sets} * ${workoutSets.reps} * coalesce(${workoutSets.weightKg}, 0)), 0)`.mapWith(Number) })
      .from(workouts)
      .leftJoin(workoutSets, eq(workoutSets.workoutId, workouts.id))
      .where(and(gte(workouts.day, from), lt(workouts.day, to)))
      .groupBy(workouts.id, workouts.type),
    db.select({ habitId: habitLogs.habitId, day: habitLogs.day, value: habitLogs.value }).from(habitLogs).where(and(gte(habitLogs.day, from), lt(habitLogs.day, to))),
    db.select().from(habits),
    fin.monthOverview(month),
    db
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(tasks)
      .where(and(eq(tasks.status, "done"), gte(tasks.completedAt, fromD), lt(tasks.completedAt, toD))),
  ]);

  const logged = meals.length;
  const sum = (f: (r: (typeof meals)[number]) => number) => meals.reduce((s, r) => s + f(r), 0);
  const food = {
    logged,
    avgKcal: logged ? Math.round(sum((r) => r.kcal) / logged) : 0,
    avgProtein: logged ? Math.round(sum((r) => r.protein) / logged) : 0,
    kcalHit: meals.filter((r) => r.kcal >= target.kcal * 0.95).length,
    proteinHit: meals.filter((r) => r.protein >= target.protein).length,
    target,
  };

  const first = weightRows[0] ?? null;
  const last = weightRows.at(-1) ?? null;
  const weight = {
    first,
    last,
    delta: first && last ? Math.round((last.kg - first.kg) * 10) / 10 : null,
    goalKg: plan.goalKg,
    planPerMonth: plan.rateKgPerMonth,
    count: weightRows.length,
  };

  const training = {
    total: workoutRows.length,
    volume: Math.round(workoutRows.reduce((s, r) => s + r.volume, 0)),
    byType: Object.fromEntries(WORKOUT_TYPES.map((t) => [t, workoutRows.filter((r) => r.type === t).length])) as Record<WorkoutType, number>,
  };

  const habitStats = habitList
    .map((h) => ({ id: h.id, name: h.name, unit: h.unit, target: h.target, met: habitRows.filter((r) => r.habitId === h.id && r.value >= h.target).length, days }))
    .sort((a, b) => b.met - a.met);

  const money = {
    inflow: overview.inflow,
    outflow: overview.outflow,
    saved: overview.savedActual,
    over: overview.budgets.filter((b) => b.kind === "expense" && b.monthly > 0 && b.actual > b.monthly).map((b) => ({ name: b.name, actual: b.actual, monthly: b.monthly })),
  };

  const label = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${from}T12:00:00Z`));
  const lines = [`Rückblick ${label}`, ""];
  lines.push(`Essen: an ${logged} von ${days} Tagen geloggt, im Schnitt ${fmtN(food.avgKcal)} kcal und ${food.avgProtein} g Protein. Kalorienziel ${food.kcalHit}×, Proteinziel ${food.proteinHit}×.`);
  if (weight.last) lines.push(`Gewicht: ${String(weight.last.kg).replace(".", ",")} kg${weight.delta != null ? ` (${weight.delta >= 0 ? "+" : ""}${String(weight.delta).replace(".", ",")} kg im Monat)` : ""}, Ziel ${String(weight.goalKg).replace(".", ",")} kg.`);
  lines.push(`Training: ${training.total} Einheiten (Push ${training.byType.push}, Pull ${training.byType.pull}, Legs ${training.byType.legs})${training.volume ? `, ${fmtN(training.volume)} kg Volumen` : ""}.`);
  if (habitStats.length) lines.push(`Gewohnheiten: ${habitStats.map((h) => `${h.name} ${h.met}/${days}`).join(", ")}.`);
  lines.push(`Geld: ${fmtN(money.inflow)} € rein, ${fmtN(money.outflow)} € raus, ${fmtN(money.saved)} € gespart.${money.over.length ? ` Über Budget: ${money.over.map((b) => b.name).join(", ")}.` : ""}`);
  lines.push(`Aufgaben: ${taskRows[0]?.n ?? 0} erledigt.`);

  return { month, label, days, food, weight, training, habits: habitStats, money, tasksDone: taskRows[0]?.n ?? 0, text: lines.join("\n") };
}
