// Rechner: aus Körperdaten Tagesziele, daraus ein Essensplan aus den eigenen Lebensmitteln.
import { isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { mealLogs } from "@/db/schema";
import { listFoods, listRecipes, type Macros, SLOT_LABEL, type Slot } from "./nutrition";
import { type Activity, palOf, type Sex } from "./settings";

/** Ein Kilo Körpermasse entspricht grob dieser Energiemenge. */
const KCAL_PER_KG = 7700;
const DAYS_PER_MONTH = 30.44;

export type Profile = {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: Activity;
  /** Geplantes Tempo, positiv für Aufbau, negativ für Abnehmen. */
  rateKgPerMonth: number;
  proteinPerKg: number;
  fatShare: number;
};

export type Calculation = {
  bmr: number;
  tdee: number;
  delta: number;
  target: Macros;
  /** Warnungen, wenn die Vorgaben körperlich unklug sind. */
  notes: string[];
};

/** Grundumsatz nach Mifflin-St Jeor. */
export function bmr(p: Pick<Profile, "sex" | "age" | "heightCm" | "weightKg">) {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  return Math.round(base + (p.sex === "m" ? 5 : -161));
}

export function calculate(p: Profile): Calculation {
  const grund = bmr(p);
  const tdee = Math.round(grund * palOf(p.activity));
  const delta = Math.round((p.rateKgPerMonth * KCAL_PER_KG) / DAYS_PER_MONTH);
  const kcal = Math.max(1200, tdee + delta);

  const protein = Math.round(p.weightKg * p.proteinPerKg);
  const fat = Math.round((kcal * p.fatShare) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));

  const notes: string[] = [];
  if (kcal < tdee * 0.75) notes.push("Das Defizit ist größer als ein Viertel deines Bedarfs. Auf Dauer verlierst du damit auch Muskeln.");
  if (delta > 600) notes.push("Über 600 kcal Überschuss am Tag landen zum großen Teil als Fett, nicht als Muskel.");
  if (fat < p.weightKg * 0.6) notes.push("Unter 0,6 g Fett je kg wird es für den Hormonhaushalt knapp. Ein höherer Fettanteil wäre besser.");
  if (carbs < 50) notes.push("So wenig Kohlenhydrate machen hartes Training zäh.");
  if (tdee + delta < 1200) notes.push("Unter 1.200 kcal wird nicht gerechnet, das Ziel steht auf dem Mindestwert.");

  return { bmr: grund, tdee, delta, target: { kcal, protein, fat, carbs }, notes };
}

// Essensplan

type Food = Awaited<ReturnType<typeof listFoods>>[number];
export type PlanItem = { name: string; grams: number; macros: Macros };
export type PlanMeal = {
  slot: Slot;
  label: string;
  share: number;
  /** Entweder ein Rezept in Portionen oder eine Zusammenstellung aus Lebensmitteln. */
  recipe: { id: number; name: string; servings: number } | null;
  items: PlanItem[];
  macros: Macros;
  targetKcal: number;
};
export type DayPlan = { meals: PlanMeal[]; total: Macros; target: Macros; problems: string[] };

/** Anteil der Tageskalorien je Mahlzeit, nach Anzahl der Mahlzeiten. */
const SPLITS: Record<number, { slot: Slot; share: number }[]> = {
  2: [
    { slot: "lunch", share: 0.5 },
    { slot: "dinner", share: 0.5 },
  ],
  3: [
    { slot: "breakfast", share: 0.3 },
    { slot: "lunch", share: 0.38 },
    { slot: "dinner", share: 0.32 },
  ],
  4: [
    { slot: "breakfast", share: 0.26 },
    { slot: "lunch", share: 0.32 },
    { slot: "dinner", share: 0.29 },
    { slot: "snack", share: 0.13 },
  ],
  5: [
    { slot: "breakfast", share: 0.22 },
    { slot: "snack", share: 0.12 },
    { slot: "lunch", share: 0.28 },
    { slot: "snack", share: 0.12 },
    { slot: "dinner", share: 0.26 },
  ],
};

const per100 = (f: Food) => ({ kcal: +f.kcal, protein: +f.protein, fat: +f.fat, carbs: +f.carbs });
const kcalShare = (f: Food) => (+f.protein * 4) / Math.max(1, +f.kcal);

/** Lebensmittel nach ihrem Makroprofil einsortieren, nicht nach Namen. */
function roles(foods: Food[]) {
  const protein = foods.filter((f) => +f.protein >= 10 && kcalShare(f) >= 0.3).sort((a, b) => +b.protein - +a.protein);
  const carb = foods.filter((f) => +f.carbs >= 35 && +f.fat < 20).sort((a, b) => +b.carbs - +a.carbs);
  // Reines Öl ist Zutat, kein Snack: es muss auch Eiweiß oder Kohlenhydrate tragen.
  const fat = foods.filter((f) => +f.fat >= 25 && (+f.protein * 4 + +f.carbs * 4) / Math.max(1, +f.kcal) >= 0.12).sort((a, b) => +b.fat - +a.fat);
  const produce = foods.filter((f) => +f.kcal <= 120 && +f.protein < 10).sort((a, b) => +a.kcal - +b.kcal);
  return { protein, carb, fat, produce };
}

const scale = (f: Food, grams: number): Macros => {
  const m = per100(f);
  const k = grams / 100;
  return { kcal: Math.round(m.kcal * k), protein: Math.round(m.protein * k * 10) / 10, fat: Math.round(m.fat * k * 10) / 10, carbs: Math.round(m.carbs * k * 10) / 10 };
};

const sum = (list: Macros[]): Macros =>
  list.reduce((a, m) => ({ kcal: a.kcal + m.kcal, protein: Math.round((a.protein + m.protein) * 10) / 10, fat: Math.round((a.fat + m.fat) * 10) / 10, carbs: Math.round((a.carbs + m.carbs) * 10) / 10 }), {
    kcal: 0,
    protein: 0,
    fat: 0,
    carbs: 0,
  });

const round5 = (g: number) => Math.max(5, Math.round(g / 5) * 5);

/**
 * Eine Mahlzeit aus einer Eiweiß- und einer Kohlenhydratquelle so dosieren, dass
 * Kalorien und Protein beide treffen. Zwei Gleichungen, zwei Unbekannte; die
 * Beilage ist dabei fest. Geht die Rechnung ins Unsinnige, wird sie begrenzt.
 */
function solve(p: Food, c: Food, side: { food: Food; grams: number } | null, kcal: number, protein: number) {
  const P = per100(p);
  const C = per100(c);
  const s = side ? scale(side.food, side.grams) : { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  const needK = kcal - s.kcal;
  const needP = protein - s.protein;
  const det = P.protein * C.kcal - P.kcal * C.protein;
  let a: number;
  let b: number;
  if (Math.abs(det) < 1e-6) {
    a = needP / Math.max(1, P.protein);
    b = (needK - a * P.kcal) / Math.max(1, C.kcal);
  } else {
    a = (needP * C.kcal - needK * C.protein) / det;
    b = (needK * P.protein - needP * P.kcal) / det;
  }
  return { pG: round5(Math.min(400, Math.max(20, a * 100))), cG: round5(Math.min(400, Math.max(0, b * 100))) };
}

/**
 * Zu welcher Tageszeit ein Rezept bisher gegessen wurde. Das ist das einzige
 * ehrliche Signal dafür, was als Frühstück durchgeht und was nicht — geraten
 * wird nichts.
 */
async function slotHistory() {
  const rows = await db
    .select({ slot: mealLogs.slot, recipeId: mealLogs.recipeId, n: sql<number>`count(*)::int` })
    .from(mealLogs)
    .where(isNotNull(mealLogs.recipeId))
    .groupBy(mealLogs.slot, mealLogs.recipeId);
  const byRecipe = new Map<number, Map<string, number>>();
  for (const r of rows) {
    if (r.recipeId == null) continue;
    const m = byRecipe.get(r.recipeId) ?? new Map<string, number>();
    m.set(r.slot, (m.get(r.slot) ?? 0) + r.n);
    byRecipe.set(r.recipeId, m);
  }
  return byRecipe;
}

const SERVING_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5];

/** Kalorien zählen doppelt so schwer wie Protein, beides soll aber passen. */
const missOf = (m: Macros, servings: number, kcal: number, protein: number) =>
  Math.abs(m.kcal * servings - kcal) / Math.max(1, kcal) + 0.5 * (Math.abs(m.protein * servings - protein) / Math.max(1, protein));

/** Die Portionszahl, mit der ein Rezept Kalorien und Protein am besten trifft. */
function bestServings(perServing: Macros, kcal: number, protein: number) {
  let best = SERVING_STEPS[0];
  for (const s of SERVING_STEPS) if (missOf(perServing, s, kcal, protein) < missOf(perServing, best, kcal, protein)) best = s;
  return best;
}

/**
 * Ein Tag, der die Ziele so gut wie möglich trifft. Zuerst kommen eigene Rezepte
 * zum Zug, weil das echte Mahlzeiten sind; was offen bleibt, wird aus einzelnen
 * Lebensmitteln dosiert.
 */
export async function buildDayPlan(target: Macros, mealsPerDay = 4): Promise<DayPlan> {
  const [foods, recipes, history] = await Promise.all([listFoods(), listRecipes(), slotHistory()]);
  const r = roles(foods);
  const problems: string[] = [];
  const usableRecipes = recipes.filter((x) => x.ingredients > 0 && x.perServing.kcal > 150);

  const split = SPLITS[mealsPerDay] ?? SPLITS[4];
  const usedRecipes = new Set<number>();
  const meals: PlanMeal[] = [];

  split.forEach((part, i) => {
    const kcal = target.kcal * part.share;
    const protein = target.protein * part.share;

    // Ein Rezept nur, wenn es die Mahlzeit ungefähr füllt und noch nicht dran war.
    const fits = usableRecipes
      .filter((x) => !usedRecipes.has(x.id))
      .map((x) => ({ x, servings: bestServings(x.perServing, kcal, protein) }))
      .map((c) => {
        const seen = history.get(c.x.id);
        const here = seen?.get(part.slot) ?? 0;
        const elsewhere = [...(seen?.entries() ?? [])].reduce((n, [sl, v]) => n + (sl === part.slot ? 0 : v), 0);
        // Schon zu dieser Tageszeit gegessen zieht an, nur zu anderen stößt ab.
        const fit = here > 0 ? -0.25 : elsewhere > 0 ? 0.3 : 0;
        return { ...c, kcalMiss: Math.abs(c.x.perServing.kcal * c.servings - kcal) / kcal, miss: missOf(c.x.perServing, c.servings, kcal, protein) + fit };
      })
      .sort((a, b) => a.miss - b.miss)[0];

    if (fits && fits.kcalMiss <= 0.2 && fits.miss <= 0.45) {
      usedRecipes.add(fits.x.id);
      const m = fits.x.perServing;
      const macros: Macros = {
        kcal: Math.round(m.kcal * fits.servings),
        protein: Math.round(m.protein * fits.servings * 10) / 10,
        fat: Math.round(m.fat * fits.servings * 10) / 10,
        carbs: Math.round(m.carbs * fits.servings * 10) / 10,
      };
      meals.push({
        slot: part.slot,
        label: SLOT_LABEL[part.slot],
        share: part.share,
        recipe: { id: fits.x.id, name: fits.x.name, servings: fits.servings },
        items: [],
        macros,
        targetKcal: Math.round(kcal),
      });
      return;
    }

    if (!r.protein.length || !r.carb.length) return;
    const p = r.protein[i % r.protein.length];
    const c = r.carb[i % r.carb.length];
    const sideFood = part.slot === "snack" ? r.fat[i % Math.max(1, r.fat.length)] : r.produce[i % Math.max(1, r.produce.length)];
    const side = sideFood ? { food: sideFood, grams: part.slot === "snack" ? 25 : 150 } : null;
    const { pG, cG } = solve(p, c, side, kcal, protein);

    const items: PlanItem[] = [{ name: p.name, grams: pG, macros: scale(p, pG) }];
    if (cG >= 20) items.push({ name: c.name, grams: cG, macros: scale(c, cG) });
    if (side) items.push({ name: side.food.name, grams: side.grams, macros: scale(side.food, side.grams) });

    meals.push({ slot: part.slot, label: SLOT_LABEL[part.slot], share: part.share, recipe: null, items, macros: sum(items.map((x) => x.macros)), targetKcal: Math.round(kcal) });
  });

  if (meals.length < split.length) problems.push("Es fehlt eine Eiweiß- oder Kohlenhydratquelle, deshalb konnten nicht alle Mahlzeiten gefüllt werden.");
  if (!history.size && meals.some((m) => m.recipe)) {
    problems.push("Welches Rezept zu welcher Tageszeit passt, weiß der Plan erst, wenn du Rezepte als Mahlzeit einträgst. Bis dahin verteilt er nur nach Nährwerten.");
  }
  const total = sum(meals.map((m) => m.macros));
  if (meals.length && Math.abs(total.kcal - target.kcal) > target.kcal * 0.1) {
    problems.push("Mit deinen Rezepten und Lebensmitteln lässt sich das Kalorienziel nicht genau treffen. Mehr Auswahl hilft.");
  }
  return { meals, total, target, problems };
}
