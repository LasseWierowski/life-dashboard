// Sonntags-Planung: Rezepte für die Woche verteilen und daraus eine Einkaufsliste machen.
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { db } from "@/db";
import { mealPlan } from "@/db/schema";
import { getTarget, listRecipes, logMeal, type Slot } from "./nutrition";
import { type Actor, audit, one } from "./services";
import { createList, recipeToShoppingList } from "./shopping";

const DAY = 86_400_000;
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const weekday = (day: string) => (new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7; // 0 = Montag

/** Montag der Woche, in der `day` liegt. */
export const weekStart = (day: string) => addDays(day, -weekday(day));
export const fmtDayShort = (day: string) => new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(day));

export async function getWeek(monday: string) {
  const [entries, recipes, target] = await Promise.all([
    db.select().from(mealPlan).where(and(gte(mealPlan.day, monday), lt(mealPlan.day, addDays(monday, 7)))).orderBy(asc(mealPlan.day), asc(mealPlan.id)),
    listRecipes(),
    getTarget(monday),
  ]);
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    const items = entries
      .filter((e) => e.day === day)
      .map((e) => {
        const r = byId.get(e.recipeId);
        return { ...e, name: r?.name ?? "?", kcal: Math.round((r?.perServing.kcal ?? 0) * e.servings), protein: Math.round((r?.perServing.protein ?? 0) * e.servings) };
      });
    return { day, items, kcal: items.reduce((s, x) => s + x.kcal, 0), protein: items.reduce((s, x) => s + x.protein, 0) };
  });
  return { monday, days, target, recipes, empty: entries.length === 0 };
}

/**
 * Schlägt für Mittag und Abend Rezepte vor: proteinreiche zuerst, abwechselnd, Portionen so,
 * dass beide Mahlzeiten zusammen gut die Hälfte des Tagesziels liefern (Rest: Frühstück, Snacks).
 */
export async function proposeWeek(actor: Actor, monday: string, opts: { slots?: Slot[]; share?: number } = {}) {
  const slots = opts.slots ?? ["lunch", "dinner"];
  const share = opts.share ?? 0.55;
  const [recipes, target] = await Promise.all([listRecipes(), getTarget(monday)]);
  const usable = recipes.filter((r) => r.ingredients > 0 && r.perServing.kcal > 150);
  if (!usable.length) throw new Error("Es gibt noch keine Rezepte mit Zutaten. Leg zuerst ein paar Rezepte an.");
  const ranked = [...usable].sort((a, b) => b.perServing.protein / b.perServing.kcal - a.perServing.protein / a.perServing.kcal);
  const perMeal = (target.kcal * share) / slots.length;
  await db.delete(mealPlan).where(and(gte(mealPlan.day, monday), lt(mealPlan.day, addDays(monday, 7))));
  const values: (typeof mealPlan.$inferInsert)[] = [];
  let i = 0;
  for (let d = 0; d < 7; d++) {
    for (const slot of slots) {
      const r = ranked[i++ % ranked.length];
      const servings = Math.min(3, Math.max(0.5, Math.round((perMeal / r.perServing.kcal) * 2) / 2));
      values.push({ day: addDays(monday, d), slot, recipeId: r.id, servings });
    }
  }
  await db.insert(mealPlan).values(values);
  await audit(actor, "propose", "meal_plan", null, { monday, entries: values.length });
  return getWeek(monday);
}

export async function addPlanEntry(actor: Actor, input: { day: string; slot: Slot; recipeId: number; servings?: number }) {
  const [row] = await db.insert(mealPlan).values({ ...input, servings: input.servings ?? 1 }).returning();
  await audit(actor, "create", "meal_plan", row.id, input);
  return row;
}

export async function removePlanEntry(actor: Actor, id: number) {
  one(await db.delete(mealPlan).where(eq(mealPlan.id, id)).returning(), "Planeintrag");
  await audit(actor, "delete", "meal_plan", id);
}

/** Alle Rezepte der Woche (Portionen summiert) auf eine neue Einkaufsliste. */
export async function weekToShopping(actor: Actor, monday: string) {
  const week = await getWeek(monday);
  const servings = new Map<number, number>();
  for (const d of week.days) for (const e of d.items) servings.set(e.recipeId, (servings.get(e.recipeId) ?? 0) + e.servings);
  if (!servings.size) throw new Error("Der Wochenplan ist leer.");
  const list = await createList(actor, `Woche ab ${fmtDayShort(monday)}`);
  for (const [recipeId, s] of servings) await recipeToShoppingList(actor, recipeId, s, list.id);
  return list;
}

/** Geplantes Essen als gegessen eintragen. */
export async function logPlanned(actor: Actor, id: number) {
  const e = one(await db.select().from(mealPlan).where(eq(mealPlan.id, id)), "Planeintrag");
  return logMeal(actor, { slot: e.slot as Slot, recipeId: e.recipeId, servings: e.servings });
}
