// Training (Push/Pull/Legs) und Gewohnheiten. Geteilt von UI, MCP, Telegram und Worker.
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { habitLogs, habits, workoutSets, workouts } from "@/db/schema";
import { type Actor, audit, one } from "./services";
import { berlinDay, berlinParts, dayKey } from "./time";

export const WORKOUT_TYPES = ["push", "pull", "legs", "other"] as const;
export type WorkoutType = (typeof WORKOUT_TYPES)[number];
export const WORKOUT_LABEL: Record<WorkoutType, string> = { push: "Push", pull: "Pull", legs: "Legs", other: "Sonstiges" };

/** Vorlage für den PPL-Split. Übungen lassen sich frei ergänzen, die Vorlage ist nur der Startpunkt. */
export const PPL_TEMPLATE: Record<Exclude<WorkoutType, "other">, { exercise: string; sets: number; reps: string }[]> = {
  push: [
    { exercise: "Bankdrücken", sets: 3, reps: "6-8" },
    { exercise: "Schrägbankdrücken KH", sets: 3, reps: "8-10" },
    { exercise: "Schulterdrücken", sets: 3, reps: "8-10" },
    { exercise: "Seitheben", sets: 3, reps: "12-15" },
    { exercise: "Trizepsdrücken Kabel", sets: 3, reps: "10-12" },
  ],
  pull: [
    { exercise: "Klimmzüge", sets: 3, reps: "6-10" },
    { exercise: "Rudern LH", sets: 3, reps: "8-10" },
    { exercise: "Latziehen", sets: 3, reps: "10-12" },
    { exercise: "Face Pulls", sets: 3, reps: "12-15" },
    { exercise: "Bizepscurls", sets: 3, reps: "10-12" },
  ],
  legs: [
    { exercise: "Kniebeugen", sets: 3, reps: "6-8" },
    { exercise: "Rumänisches Kreuzheben", sets: 3, reps: "8-10" },
    { exercise: "Beinpresse", sets: 3, reps: "10-12" },
    { exercise: "Beinbeuger", sets: 3, reps: "10-12" },
    { exercise: "Wadenheben", sets: 4, reps: "12-15" },
  ],
};

export type SetInput = { exercise: string; sets?: number; reps: number; weightKg?: number | null };

const num = (s: string) => Number(s.replace(",", "."));

/**
 * Liest Zeilen wie „Bankdrücken 3x8 60“, „Klimmzüge 3x10“, „Kniebeugen 4 x 6 @ 80kg“ oder „Seitheben 12 10kg“.
 * Ungültige Zeilen werden gemeldet statt still übersprungen.
 */
export function parseSets(text: string): { sets: SetInput[]; errors: string[] } {
  const sets: SetInput[] = [];
  const errors: string[] = [];
  for (const raw of text.split(/\n|;/)) {
    const line = raw.trim().replace(/^[-•*]\s*/, "");
    if (!line) continue;
    const m = line.match(/^(.+?)\s+(?:(\d+)\s*[x×*]\s*)?(\d+)(?:\s*(?:wdh|reps?))?(?:\s*(?:@|mit|x)?\s*(\d+(?:[.,]\d+)?)\s*(?:kg)?)?\s*$/i);
    if (!m) {
      errors.push(line);
      continue;
    }
    sets.push({ exercise: m[1].trim(), sets: m[2] ? +m[2] : 1, reps: +m[3], weightKg: m[4] ? num(m[4]) : null });
  }
  return { sets, errors };
}

export async function logWorkout(actor: Actor, input: { day?: string; type: WorkoutType; note?: string | null; durationMin?: number | null; sets?: SetInput[] }) {
  const day = input.day ?? dayKey(new Date());
  const [w] = await db.insert(workouts).values({ day, type: input.type, note: input.note ?? null, durationMin: input.durationMin ?? null }).returning();
  if (input.sets?.length) await addSets(actor, w.id, input.sets, false);
  await audit(actor, "create", "workout", w.id, input);
  return w;
}

export async function addSets(actor: Actor, workoutId: number, sets: SetInput[], log = true) {
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${workoutSets.position}), -1)`.mapWith(Number) }).from(workoutSets).where(eq(workoutSets.workoutId, workoutId));
  const rows = await db
    .insert(workoutSets)
    .values(sets.map((s, i) => ({ workoutId, exercise: s.exercise.trim(), sets: s.sets ?? 1, reps: s.reps, weightKg: s.weightKg ?? null, position: max + 1 + i })))
    .returning();
  if (log) await audit(actor, "add_sets", "workout", workoutId, sets);
  return rows;
}

export async function deleteSet(actor: Actor, id: number) {
  one(await db.delete(workoutSets).where(eq(workoutSets.id, id)).returning(), "Satz");
  await audit(actor, "delete", "workout_set", id);
}

export async function deleteWorkout(actor: Actor, id: number) {
  one(await db.delete(workouts).where(eq(workouts.id, id)).returning(), "Training");
  await audit(actor, "delete", "workout", id);
}

export async function listWorkouts(limit = 30) {
  const ws = await db.select().from(workouts).orderBy(desc(workouts.day), desc(workouts.id)).limit(limit);
  const sets = ws.length ? await db.select().from(workoutSets).where(inArray(workoutSets.workoutId, ws.map((w) => w.id))).orderBy(asc(workoutSets.position), asc(workoutSets.id)) : [];
  return ws.map((w) => {
    const own = sets.filter((s) => s.workoutId === w.id);
    const volume = Math.round(own.reduce((s, x) => s + x.sets * x.reps * (x.weightKg ?? 0), 0));
    return { ...w, sets: own, volume };
  });
}

export const getWorkout = async (id: number) => (await listWorkouts(500)).find((w) => w.id === id) ?? null;

/** Nächster Tag im Split: auf Push folgt Pull, auf Pull Legs, auf Legs Push. */
export async function nextWorkoutType(): Promise<Exclude<WorkoutType, "other">> {
  const [last] = await db.select().from(workouts).where(inArray(workouts.type, ["push", "pull", "legs"])).orderBy(desc(workouts.day), desc(workouts.id)).limit(1);
  if (!last) return "push";
  return last.type === "push" ? "pull" : last.type === "pull" ? "legs" : "push";
}

/** Letzte Leistung je Übung, für Hinweise wie „letztes Mal 60 kg × 8 → heute 62,5 kg probieren“. */
export async function lastPerformance(exercises: string[]) {
  if (!exercises.length) return new Map<string, { day: string; reps: number; weightKg: number | null; sets: number }>();
  const rows = await db
    .select({ exercise: workoutSets.exercise, day: workouts.day, reps: workoutSets.reps, weightKg: workoutSets.weightKg, sets: workoutSets.sets })
    .from(workoutSets)
    .innerJoin(workouts, eq(workouts.id, workoutSets.workoutId))
    .where(inArray(sql`lower(${workoutSets.exercise})`, exercises.map((e) => e.toLowerCase())))
    .orderBy(desc(workouts.day), desc(workoutSets.weightKg));
  const m = new Map<string, { day: string; reps: number; weightKg: number | null; sets: number }>();
  for (const r of rows) if (!m.has(r.exercise.toLowerCase())) m.set(r.exercise.toLowerCase(), r);
  return m;
}

/** Vorschlag für das nächste Training mit Zielgewichten (doppelte Progression). */
export async function workoutPlan(type?: Exclude<WorkoutType, "other">) {
  const t = type ?? (await nextWorkoutType());
  const template = PPL_TEMPLATE[t];
  const last = await lastPerformance(template.map((x) => x.exercise));
  return {
    type: t,
    label: WORKOUT_LABEL[t],
    exercises: template.map((x) => {
      const prev = last.get(x.exercise.toLowerCase()) ?? null;
      const top = Number(x.reps.split("-").pop());
      let hint: string | null = null;
      if (prev?.weightKg) hint = prev.reps >= top ? `${prev.weightKg} kg × ${prev.reps} geschafft → ${fmtKg(prev.weightKg + (prev.weightKg >= 40 ? 2.5 : 1))} kg probieren` : `${prev.weightKg} kg × ${prev.reps} → eine Wiederholung mehr`;
      else if (prev) hint = `zuletzt ${prev.reps} Wdh.`;
      return { ...x, prev, hint };
    }),
  };
}

const fmtKg = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

export async function trainingStats(days = 28) {
  const since = dayKey(berlinDay(new Date(), -days).start);
  const rows = await db.select().from(workouts).where(gte(workouts.day, since));
  const weekSince = dayKey(berlinDay(new Date(), -6).start);
  return {
    total: rows.length,
    perWeek: Math.round((rows.length / (days / 7)) * 10) / 10,
    thisWeek: rows.filter((r) => r.day >= weekSince).length,
    byType: Object.fromEntries(WORKOUT_TYPES.map((t) => [t, rows.filter((r) => r.type === t).length])) as Record<WorkoutType, number>,
    lastDay: rows.map((r) => r.day).sort().at(-1) ?? null,
  };
}

// Gewohnheiten

export async function listHabits(includeInactive = false) {
  const q = db.select().from(habits).orderBy(asc(habits.position), asc(habits.id));
  return includeInactive ? q : q.where(eq(habits.active, true));
}

/** „9:5“, „09:05“ oder „0905“ zu „09:05“; alles andere zu null. */
export function parseTimeOfDay(s: string | null | undefined) {
  const m = s?.trim().match(/^(\d{1,2}):?(\d{2})$/);
  if (!m) return null;
  const [h, min] = [+m[1], +m[2]];
  return h < 24 && min < 60 ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : null;
}

export async function upsertHabit(actor: Actor, input: { id?: number | null; name: string; unit?: string | null; target?: number; step?: number; remindAt?: string | null; active?: boolean }) {
  const values = { name: input.name.trim(), unit: input.unit?.trim() || null, target: input.target ?? 1, step: input.step ?? 1, remindAt: parseTimeOfDay(input.remindAt), active: input.active ?? true };
  const [row] = input.id ? await db.update(habits).set(values).where(eq(habits.id, input.id)).returning() : await db.insert(habits).values(values).returning();
  await audit(actor, input.id ? "update" : "create", "habit", row.id, values);
  return row;
}

export async function deleteHabit(actor: Actor, id: number) {
  one(await db.delete(habits).where(eq(habits.id, id)).returning(), "Gewohnheit");
  await audit(actor, "delete", "habit", id);
}

export async function findHabit(nameOrId: string | number) {
  const all = await listHabits(true);
  if (typeof nameOrId === "number") return all.find((h) => h.id === nameOrId) ?? null;
  const n = nameOrId.trim().toLowerCase();
  return all.find((h) => h.name.toLowerCase() === n) ?? all.find((h) => h.name.toLowerCase().startsWith(n)) ?? null;
}

/** Setzt (mode "set") oder erhöht (mode "add") den Tageswert. Unter null geht es nicht. */
export async function logHabit(actor: Actor, habitId: number, value: number, opts: { day?: string; mode?: "set" | "add" } = {}) {
  const day = opts.day ?? dayKey(new Date());
  const add = opts.mode === "add";
  const [row] = await db
    .insert(habitLogs)
    .values({ habitId, day, value: Math.max(0, value) })
    .onConflictDoUpdate({ target: [habitLogs.habitId, habitLogs.day], set: { value: add ? sql`greatest(0, ${habitLogs.value} + ${value})` : Math.max(0, value) } })
    .returning();
  await audit(actor, add ? "add" : "set", "habit_log", habitId, { day, value });
  return row;
}

/** Heutiger Stand plus Serie (Tage in Folge mit erreichtem Ziel) je Gewohnheit. */
export async function habitsToday(now = new Date()) {
  const list = await listHabits();
  const today = dayKey(now);
  const since = dayKey(berlinDay(now, -90).start);
  const logs = list.length ? await db.select().from(habitLogs).where(and(inArray(habitLogs.habitId, list.map((h) => h.id)), gte(habitLogs.day, since), lte(habitLogs.day, today))) : [];
  return list.map((h) => {
    const byDay = new Map(logs.filter((l) => l.habitId === h.id).map((l) => [l.day, l.value]));
    const value = byDay.get(today) ?? 0;
    let streak = 0;
    let off = value >= h.target ? 0 : -1;
    while (off > -91 && (byDay.get(dayKey(berlinDay(now, off).start)) ?? 0) >= h.target) {
      streak++;
      off--;
    }
    const week = Array.from({ length: 7 }, (_, i) => {
      const d = dayKey(berlinDay(now, i - 6).start);
      return { day: d, value: byDay.get(d) ?? 0, met: (byDay.get(d) ?? 0) >= h.target };
    });
    return { ...h, value, done: value >= h.target, streak, week };
  });
}

/**
 * Gewohnheiten, deren Erinnerungszeit heute erreicht ist und die noch offen sind.
 * `lateMin` sagt, wie lange sie schon ansteht.
 */
export async function habitsDue(now = new Date()) {
  const p = berlinParts(now);
  const minutesNow = p.hour * 60 + p.minute;
  return (await habitsToday(now))
    .filter((h) => h.remindAt && !h.done)
    .map((h) => ({ ...h, lateMin: minutesNow - (+h.remindAt!.slice(0, 2) * 60 + +h.remindAt!.slice(3, 5)) }))
    .filter((h) => h.lateMin >= 0);
}

export const fmtHabit = (h: { unit: string | null; target: number }, v: number) =>
  h.unit ? `${String(Math.round(v * 10) / 10).replace(".", ",")}/${String(h.target).replace(".", ",")} ${h.unit}` : v >= h.target ? "erledigt" : "offen";
