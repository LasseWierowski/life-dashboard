// Ernährung: Lebensmittel, Rezepte, Mahlzeiten-Log, Ziele, Gewicht. Geteilt von UI, MCP und Worker.
import { and, asc, desc, eq, gte, ilike, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, foods, mealLogs, nutritionTargets, recipeItems, recipes, settings, tasks, weights } from "@/db/schema";
import { cacheRemoteImage, saveImage } from "./images";
import { type Actor, audit, one } from "./services";
import { removeUpload } from "./uploads";
import { berlinDay, berlinParts, dayKey, parseDateInput } from "./time";

export const SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_LABEL: Record<Slot, string> = { breakfast: "Frühstück", lunch: "Mittag", dinner: "Abend", snack: "Snack" };

/** Mahlzeit passend zur Uhrzeit. */
export function defaultSlot(now = new Date()): Slot {
  const h = berlinParts(now).hour;
  if (h >= 4 && h < 11) return "breakfast";
  if (h >= 11 && h < 15) return "lunch";
  if (h >= 17 && h < 22) return "dinner";
  return "snack";
}

export type Macros = { kcal: number; protein: number; fat: number; carbs: number };
type Food = typeof foods.$inferSelect;
type Recipe = typeof recipes.$inferSelect;

const ZERO: Macros = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
const addM = (a: Macros, b: Macros): Macros => ({ kcal: a.kcal + b.kcal, protein: a.protein + b.protein, fat: a.fat + b.fat, carbs: a.carbs + b.carbs });
const scaleM = (m: Macros, f: number): Macros => ({ kcal: m.kcal * f, protein: m.protein * f, fat: m.fat * f, carbs: m.carbs * f });
const r1 = (n: number) => Math.round(n * 10) / 10;
export const roundM = (m: Macros): Macros => ({ kcal: Math.round(m.kcal), protein: r1(m.protein), fat: r1(m.fat), carbs: r1(m.carbs) });
const macrosOf = (x: Macros): Macros => ({ kcal: x.kcal, protein: x.protein, fat: x.fat, carbs: x.carbs });

/** Standardwert, falls keine Portion hinterlegt ist. */
const portionOf = (f: Food) => f.portionG ?? 100;

// Lebensmittel

export type FoodInput = {
  name: string;
  brand?: string | null;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  portionG?: number | null;
  source?: "manual" | "openfoodfacts";
  barcode?: string | null;
  imagePath?: string | null;
};

export async function createFood(actor: Actor, input: FoodInput) {
  const [food] = await db.insert(foods).values(input).returning();
  await audit(actor, "create", "food", food.id, input);
  return food;
}

export const getFood = async (id: number) => (await db.select().from(foods).where(eq(foods.id, id)))[0] ?? null;
export const listFoods = () => db.select().from(foods).orderBy(asc(foods.name));

export function searchLocalFoods(q: string, limit = 20) {
  const like = `%${q.trim()}%`;
  return db
    .select()
    .from(foods)
    .where(or(ilike(foods.name, like), ilike(foods.brand, like), eq(foods.barcode, q.trim())))
    .orderBy(asc(foods.name))
    .limit(limit);
}

// Open Food Facts

type OffProduct = {
  code?: string;
  product_name?: string;
  product_name_de?: string;
  brands?: string;
  serving_quantity?: number | string;
  image_front_small_url?: string;
  image_front_url?: string;
  nutriments?: Record<string, number | string | undefined>;
};

const OFF_FIELDS = "code,product_name,product_name_de,brands,serving_quantity,nutriments,image_front_small_url,image_front_url";
const n = (v: unknown) => (v === undefined || v === null || v === "" || isNaN(Number(v)) ? null : Number(v));

function fromOff(p: OffProduct): (FoodInput & { barcode: string; imageUrl: string | null }) | null {
  const nut = p.nutriments ?? {};
  const kj = n(nut["energy_100g"]);
  const kcal = n(nut["energy-kcal_100g"]) ?? (kj != null ? kj / 4.184 : null);
  const name = (p.product_name_de || p.product_name || "").trim();
  if (kcal == null || !name || !p.code) return null;
  return {
    name,
    brand: p.brands?.split(",")[0]?.trim() || null,
    kcal: Math.round(kcal),
    protein: r1(n(nut.proteins_100g) ?? 0),
    fat: r1(n(nut.fat_100g) ?? 0),
    carbs: r1(n(nut.carbohydrates_100g) ?? 0),
    portionG: n(p.serving_quantity),
    source: "openfoodfacts",
    barcode: p.code,
    imageUrl: p.image_front_url || p.image_front_small_url || null,
  };
}

async function off<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { "user-agent": "LifeDashboard/1.0 (private)" }, signal: AbortSignal.timeout(12_000) });
  } catch {
    throw new Error("Open Food Facts ist gerade nicht erreichbar.");
  }
  if (res.status === 404) return {} as T;
  if (!res.ok) throw new Error(`Open Food Facts antwortet mit ${res.status}.`);
  return res.json() as Promise<T>;
}

export async function offProduct(barcode: string) {
  const data = await off<{ product?: OffProduct }>(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OFF_FIELDS}`);
  return data.product ? fromOff({ ...data.product, code: data.product.code ?? barcode }) : null;
}

/** Suche bei Open Food Facts nach Name oder Barcode (8–14 Ziffern). Nichts wird gespeichert. */
export async function searchOpenFoodFacts(q: string, limit = 10) {
  const query = q.trim();
  if (/^\d{8,14}$/.test(query)) {
    const p = await offProduct(query);
    return p ? [p] : [];
  }
  const params = new URLSearchParams({ search_terms: query, search_simple: "1", action: "process", json: "1", page_size: String(limit * 2), fields: OFF_FIELDS, lc: "de", cc: "de" });
  const data = await off<{ products?: OffProduct[] }>(`https://world.openfoodfacts.org/cgi/search.pl?${params}`);
  return (data.products ?? []).map(fromOff).filter((p) => p !== null).slice(0, limit);
}

/** Übernimmt ein Produkt von Open Food Facts als Lebensmittel (oder liefert das schon vorhandene). */
export async function importOffFood(actor: Actor, barcode: string) {
  const existing = (await db.select().from(foods).where(eq(foods.barcode, barcode)))[0];
  if (existing) return existing;
  const p = await offProduct(barcode);
  if (!p) throw new Error(`Kein Produkt mit Nährwerten zu Barcode ${barcode} gefunden.`);
  const { imageUrl, ...input } = p;
  let imagePath: string | null = null;
  // Produktbild einmal lokal speichern; schlägt es fehl, geht es ohne Bild weiter.
  if (imageUrl && /^https:\/\/([\w-]+\.)*openfoodfacts\.org\//.test(imageUrl)) imagePath = await cacheRemoteImage("off", barcode.replace(/\D/g, ""), imageUrl).catch(() => null);
  return createFood(actor, { ...input, imagePath });
}

/** Lokale Treffer zuerst, dann Open Food Facts (ohne Barcodes, die schon lokal sind). */
export async function searchFoods(q: string, opts: { online?: boolean; limit?: number } = {}) {
  const local = await searchLocalFoods(q, opts.limit ?? 20);
  let online: Awaited<ReturnType<typeof searchOpenFoodFacts>> = [];
  let onlineError: string | null = null;
  if (opts.online ?? true) {
    try {
      const known = new Set(local.map((f) => f.barcode).filter(Boolean));
      online = (await searchOpenFoodFacts(q, opts.limit ?? 10)).filter((p) => !known.has(p.barcode));
    } catch (e) {
      onlineError = (e as Error).message;
    }
  }
  return { local, online, onlineError };
}

// Rezepte

export type RecipeItemInput = { foodId: number; grams: number };

async function recipeRows(recipeIds?: number[]) {
  const rows = await db
    .select({ item: recipeItems, food: foods })
    .from(recipeItems)
    .innerJoin(foods, eq(recipeItems.foodId, foods.id))
    .where(recipeIds ? inArray(recipeItems.recipeId, recipeIds) : undefined)
    .orderBy(asc(recipeItems.id));
  return rows.map(({ item, food }) => ({
    id: item.id,
    recipeId: item.recipeId,
    foodId: food.id,
    name: food.name,
    grams: item.grams,
    macros: scaleM(macrosOf(food), item.grams / 100),
  }));
}

function summarize(recipe: Recipe, items: Awaited<ReturnType<typeof recipeRows>>) {
  const total = items.reduce((s, i) => addM(s, i.macros), ZERO);
  const servings = recipe.servings || 1;
  return { ...recipe, items, total: roundM(total), perServing: roundM(scaleM(total, 1 / servings)) };
}

export async function listRecipes() {
  const [all, items] = await Promise.all([db.select().from(recipes).orderBy(asc(recipes.name)), recipeRows()]);
  return all.map((r) => {
    const s = summarize(r, items.filter((i) => i.recipeId === r.id));
    return { id: s.id, name: s.name, servings: s.servings, notes: s.notes, imagePath: s.imagePath, perServing: s.perServing, total: s.total, ingredients: s.items.length };
  });
}

/** Rezept mit Zutaten; mit `servings` werden Mengen und Nährwerte auf diese Portionenzahl skaliert. */
export async function getRecipe(id: number, servings?: number) {
  const recipe = (await db.select().from(recipes).where(eq(recipes.id, id)))[0];
  if (!recipe) return null;
  const s = summarize(recipe, await recipeRows([id]));
  const target = servings && servings > 0 ? servings : recipe.servings;
  const factor = target / (recipe.servings || 1);
  return {
    ...s,
    items: s.items.map((i) => ({ ...i, macros: roundM(i.macros) })),
    scaled: {
      servings: target,
      factor: r1(factor * 100) / 100,
      items: s.items.map((i) => ({ foodId: i.foodId, name: i.name, grams: Math.round(i.grams * factor) })),
      total: roundM(scaleM(s.total, factor)),
    },
  };
}

export async function createRecipe(actor: Actor, input: { name: string; servings?: number; notes?: string | null; totalWeightG?: number | null; items?: RecipeItemInput[] }) {
  const { items = [], ...values } = input;
  const recipe = await db.transaction(async (tx) => {
    const [r] = await tx.insert(recipes).values({ ...values, servings: values.servings ?? 1 }).returning();
    if (items.length) await tx.insert(recipeItems).values(items.map((i) => ({ ...i, recipeId: r.id })));
    return r;
  });
  await audit(actor, "create", "recipe", recipe.id, input);
  return (await getRecipe(recipe.id))!;
}

export async function updateRecipe(
  actor: Actor,
  id: number,
  patch: { name?: string; servings?: number; notes?: string | null; totalWeightG?: number | null; items?: RecipeItemInput[] },
) {
  const { items, ...values } = patch;
  await db.transaction(async (tx) => {
    one(await tx.update(recipes).set({ ...values, updatedAt: new Date() }).where(eq(recipes.id, id)).returning(), "Rezept");
    if (items) {
      await tx.delete(recipeItems).where(eq(recipeItems.recipeId, id));
      if (items.length) await tx.insert(recipeItems).values(items.map((i) => ({ ...i, recipeId: id })));
    }
  });
  await audit(actor, "update", "recipe", id, patch);
  return (await getRecipe(id))!;
}

export async function addRecipeItem(actor: Actor, recipeId: number, item: RecipeItemInput) {
  const [row] = await db.insert(recipeItems).values({ ...item, recipeId }).returning();
  await db.update(recipes).set({ updatedAt: new Date() }).where(eq(recipes.id, recipeId));
  await audit(actor, "create", "recipe_item", row.id, { recipeId, ...item });
}

export async function updateRecipeItem(actor: Actor, id: number, grams: number) {
  one(await db.update(recipeItems).set({ grams }).where(eq(recipeItems.id, id)).returning(), "Zutat");
  await audit(actor, "update", "recipe_item", id, { grams });
}

export async function removeRecipeItem(actor: Actor, id: number) {
  one(await db.delete(recipeItems).where(eq(recipeItems.id, id)).returning(), "Zutat");
  await audit(actor, "delete", "recipe_item", id);
}

export async function setRecipeImage(actor: Actor, id: number, image: Buffer | null) {
  const recipe = one(await db.select().from(recipes).where(eq(recipes.id, id)), "Rezept");
  const imagePath = image ? await saveImage("recipes", `${id}-${Date.now()}`, image) : null;
  await db.update(recipes).set({ imagePath, updatedAt: new Date() }).where(eq(recipes.id, id));
  if (recipe.imagePath) await removeUpload(recipe.imagePath);
  await audit(actor, image ? "set_image" : "remove_image", "recipe", id);
  return imagePath;
}

export async function deleteRecipe(actor: Actor, id: number) {
  const recipe = one(await db.delete(recipes).where(eq(recipes.id, id)).returning(), "Rezept");
  if (recipe.imagePath) await removeUpload(recipe.imagePath);
  await audit(actor, "delete", "recipe", id);
}

// Mahlzeiten

export type MealInput = {
  slot: Slot;
  eatenAt?: Date;
  foodId?: number;
  grams?: number;
  recipeId?: number;
  servings?: number;
  /** Schnell-Eintrag ohne Lebensmittel: Name + kcal (Makros optional). */
  label?: string;
  kcal?: number;
  protein?: number;
  fat?: number;
  carbs?: number;
};

export async function logMeal(actor: Actor, input: MealInput) {
  let values: typeof mealLogs.$inferInsert;
  const eatenAt = input.eatenAt ?? new Date();
  if (input.foodId) {
    const food = await getFood(input.foodId);
    if (!food) throw new Error("Lebensmittel nicht gefunden");
    const grams = input.grams ?? portionOf(food);
    values = { slot: input.slot, eatenAt, foodId: food.id, grams, label: input.label ?? food.name, ...roundM(scaleM(macrosOf(food), grams / 100)) };
  } else if (input.recipeId) {
    const recipe = await getRecipe(input.recipeId);
    if (!recipe) throw new Error("Rezept nicht gefunden");
    const servings = input.servings ?? 1;
    values = { slot: input.slot, eatenAt, recipeId: recipe.id, servings, label: input.label ?? recipe.name, ...roundM(scaleM(recipe.perServing, servings)) };
  } else {
    if (input.kcal == null) throw new Error("Für einen Schnell-Eintrag sind kcal nötig (oder food_id / recipe_id).");
    values = {
      slot: input.slot,
      eatenAt,
      label: input.label?.trim() || "Snack",
      kcal: Math.round(input.kcal),
      protein: input.protein ?? 0,
      fat: input.fat ?? 0,
      carbs: input.carbs ?? 0,
    };
  }
  const [log] = await db.insert(mealLogs).values(values).returning();
  await audit(actor, "create", "meal_log", log.id, input);
  return log;
}

export async function deleteMealLog(actor: Actor, id: number) {
  const log = one(await db.delete(mealLogs).where(eq(mealLogs.id, id)).returning(), "Eintrag");
  await audit(actor, "delete", "meal_log", id, { label: log.label, kcal: log.kcal });
  return log;
}

// Ziele

/** Fällt nur, solange niemand eigene Ziele gesetzt hat. Siehe /einstellungen/rechner. */
export const DEFAULT_TARGET: Macros = { kcal: 2000, protein: 120, fat: 65, carbs: 230 };

const allTargets = () => db.select().from(nutritionTargets).orderBy(desc(nutritionTargets.validFrom));

function targetFor(day: string, targets: Awaited<ReturnType<typeof allTargets>>): Macros & { validFrom: string | null } {
  const t = targets.find((x) => x.validFrom <= day) ?? targets.at(-1);
  return t ? { validFrom: t.validFrom, ...macrosOf(t) } : { validFrom: null, ...DEFAULT_TARGET };
}

export async function getTarget(day = dayKey(new Date())) {
  return targetFor(day, await allTargets());
}

export async function setTarget(actor: Actor, input: Macros & { validFrom?: string }) {
  const validFrom = input.validFrom ?? dayKey(new Date());
  const values = { validFrom, kcal: input.kcal, protein: input.protein, fat: input.fat, carbs: input.carbs };
  const [row] = await db.insert(nutritionTargets).values(values).onConflictDoUpdate({ target: nutritionTargets.validFrom, set: values }).returning();
  await audit(actor, "set", "nutrition_target", row.id, values);
  return row;
}

// Tagesauswertung

/** Tag als "YYYY-MM-DD" → Start/Ende in Berlin. */
export function dayRange(day?: string) {
  return day ? berlinDay(parseDateInput(day)) : berlinDay();
}

export async function nutritionDay(day?: string) {
  const { start, end } = dayRange(day);
  const key = dayKey(start);
  const [logs, target] = await Promise.all([
    db.select().from(mealLogs).where(and(gte(mealLogs.eatenAt, start), lt(mealLogs.eatenAt, end))).orderBy(asc(mealLogs.eatenAt), asc(mealLogs.id)),
    getTarget(key),
  ]);
  const totals = roundM(logs.reduce((s, l) => addM(s, macrosOf(l)), ZERO));
  const remaining = roundM({
    kcal: Math.max(0, target.kcal - totals.kcal),
    protein: Math.max(0, target.protein - totals.protein),
    fat: Math.max(0, target.fat - totals.fat),
    carbs: Math.max(0, target.carbs - totals.carbs),
  });
  const bySlot = Object.fromEntries(SLOTS.map((s) => [s, logs.filter((l) => l.slot === s)])) as Record<Slot, typeof logs>;
  return { date: key, start, target, totals, remaining, bySlot, logs };
}

const berlinDate = sql<string>`to_char(${mealLogs.eatenAt} at time zone 'Europe/Berlin', 'YYYY-MM-DD')`;

/** Tage in Folge mit erreichtem Proteinziel. Heute zählt mit, sobald das Ziel erreicht ist. */
export async function proteinStreak(now = new Date()) {
  const since = berlinDay(now, -120).start;
  const [rows, targets] = await Promise.all([
    db
      .select({ day: berlinDate, protein: sql<number>`sum(${mealLogs.protein})`.mapWith(Number) })
      .from(mealLogs)
      .where(gte(mealLogs.eatenAt, since))
      .groupBy(berlinDate),
    allTargets(),
  ]);
  const byDay = new Map(rows.map((r) => [r.day, r.protein]));
  const met = (d: string) => (byDay.get(d) ?? 0) >= targetFor(d, targets).protein;
  let streak = 0;
  let offset = met(dayKey(now)) ? 0 : -1;
  while (offset > -121 && met(dayKey(berlinDay(now, offset).start))) {
    streak++;
    offset--;
  }
  return streak;
}

// Gewicht

export type WeightPlan = { startKg: number; startDate: string; goalKg: number; rateKgPerMonth: number };
export const DEFAULT_PLAN: WeightPlan = { startKg: 71, startDate: "2026-11-01", goalKg: 80, rateKgPerMonth: 1.3 };
const PLAN_KEY = "weight_plan";

export async function getWeightPlan(): Promise<WeightPlan> {
  const [row] = await db.select().from(settings).where(eq(settings.key, PLAN_KEY));
  return row ? { ...DEFAULT_PLAN, ...JSON.parse(row.value) } : DEFAULT_PLAN;
}

export async function setWeightPlan(actor: Actor, patch: Partial<WeightPlan>) {
  const plan = { ...(await getWeightPlan()), ...patch };
  const value = JSON.stringify(plan);
  await db.insert(settings).values({ key: PLAN_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  await audit(actor, "set", "weight_plan", null, plan);
  return plan;
}

export async function logWeight(actor: Actor, input: { kg: number; date?: string }) {
  const values = { date: input.date ?? dayKey(new Date()), kg: input.kg };
  const [row] = await db.insert(weights).values(values).onConflictDoUpdate({ target: weights.date, set: { kg: values.kg } }).returning();
  await audit(actor, "set", "weight", null, values);
  return row;
}

export async function deleteWeight(actor: Actor, date: string) {
  one(await db.delete(weights).where(eq(weights.date, date)).returning(), "Gewicht");
  await audit(actor, "delete", "weight", null, { date });
}

const DAY_MS = 86_400_000;
const MONTH_DAYS = 30.44;
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY_MS;

/** Verlauf, Plan-Soll und Tempo (kg/Monat über die letzten ~4 Wochen). */
export async function weightHistory(days = 180) {
  const since = dayKey(berlinDay(new Date(), -days).start);
  const [entries, plan] = await Promise.all([db.select({ date: weights.date, kg: weights.kg }).from(weights).where(gte(weights.date, since)).orderBy(asc(weights.date)), getWeightPlan()]);
  const today = dayKey(new Date());
  const planned = (d: string) => r1(Math.min(plan.goalKg, plan.startKg + (Math.max(0, daysBetween(plan.startDate, d)) / MONTH_DAYS) * plan.rateKgPerMonth));
  const latest = entries.at(-1) ?? null;
  let pace: number | null = null;
  if (latest) {
    const ref = entries.find((e) => daysBetween(e.date, latest.date) <= 35 && daysBetween(e.date, latest.date) >= 7);
    if (ref) pace = r1(((latest.kg - ref.kg) / daysBetween(ref.date, latest.date)) * MONTH_DAYS);
  }
  const current = latest?.kg ?? plan.startKg;
  const progressPct = Math.round(Math.max(0, Math.min(1, (current - plan.startKg) / (plan.goalKg - plan.startKg))) * 100);
  return {
    plan,
    entries: entries.map((e) => ({ ...e, planned: planned(e.date) })),
    latest,
    plannedToday: planned(today),
    deltaToPlan: latest ? r1(latest.kg - planned(latest.date)) : null,
    pace,
    progressPct,
  };
}

// Vorschläge und Heute-Karte

/** Snacks: Lebensmittel mit Portion, die man so isst (keine Rohzutaten, kein Öl). */
const snackable = (f: Food) => f.portionG != null && !/\broh\b|\(roh\)|öl\b/i.test(f.name);

export type Suggestion = { kind: "recipe" | "food"; id: number; label: string; amount: string; kcal: number; protein: number };

export async function suggestions(remaining: Macros, limit = 3): Promise<Suggestion[]> {
  if (remaining.kcal < 80) return [];
  const [recs, fs] = await Promise.all([listRecipes(), listFoods()]);
  const cands: Suggestion[] = [
    ...recs.filter((r) => r.ingredients > 0).map((r) => ({ kind: "recipe" as const, id: r.id, label: r.name, amount: "1 Portion", kcal: r.perServing.kcal, protein: r.perServing.protein })),
    ...fs.filter(snackable).map((f) => {
      const m = roundM(scaleM(macrosOf(f), portionOf(f) / 100));
      return { kind: "food" as const, id: f.id, label: f.name, amount: `${portionOf(f)} g`, kcal: m.kcal, protein: m.protein };
    }),
  ];
  const remK = remaining.kcal;
  const remP = remaining.protein;
  const score = (c: Suggestion) =>
    (remP > 0 ? (Math.min(c.protein, remP) / remP) * 1.5 : 0) + Math.min(c.kcal, remK) / remK - (Math.max(0, c.kcal - remK - 100) / remK) * 3;
  return cands
    .filter((c) => c.kcal > 0 && c.kcal <= remK + 150)
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit);
}

function motivation(day: Awaited<ReturnType<typeof nutritionDay>>, streak: number, hour: number) {
  const { totals, remaining, target } = day;
  if (totals.kcal === 0) return hour < 11 ? "Neuer Tag, neue Chance. Ein gutes Frühstück legt die Basis." : "Noch nichts geloggt. Fang mit etwas Einfachem an.";
  if (remaining.kcal === 0 && remaining.protein === 0) return streak > 1 ? `Ziel erreicht, Tag ${streak} in Folge. So wächst du.` : "Ziel erreicht. Genau so geht Aufbau.";
  if (remaining.kcal === 0) return `Kalorien sind drin. Beim Protein fehlen noch ${Math.round(remaining.protein)} g.`;
  if (remaining.protein === 0) return "Protein ist geschafft. Jetzt noch die restlichen Kalorien.";
  const share = totals.kcal / target.kcal;
  if (hour >= 18 && share < 0.6) return "Heute ist noch einiges offen. Ein Shake hilft schnell.";
  if (share >= 0.75) return "Fast geschafft. Ein Snack noch, dann passt der Tag.";
  return "Du bist auf Kurs. Bleib dran.";
}

const TRAINING = /\b(push|pull|legs|beine|oberkörper|unterkörper|ganzkörper)\b/i;

/** Daten für die Karte „Heute noch“. */
export async function todayCard(now = new Date()) {
  const { start, end } = berlinDay(now);
  const [day, streak, weight, todayEvents, todayTasks] = await Promise.all([
    nutritionDay(dayKey(now)),
    proteinStreak(now),
    weightHistory(60),
    db.select().from(events).where(and(gte(events.startsAt, start), lt(events.startsAt, end))).orderBy(asc(events.startsAt)),
    db
      .select({ status: tasks.status, n: sql<number>`count(*)`.mapWith(Number) })
      .from(tasks)
      .where(and(gte(tasks.dueAt, start), lt(tasks.dueAt, end), or(eq(tasks.status, "open"), eq(tasks.status, "done"))))
      .groupBy(tasks.status),
  ]);
  const done = todayTasks.find((t) => t.status === "done")?.n ?? 0;
  const total = todayTasks.reduce((s, t) => s + t.n, 0);
  return {
    day,
    streak,
    sentence: motivation(day, streak, berlinParts(now).hour),
    suggestions: await suggestions(day.remaining),
    training: todayEvents.filter((e) => TRAINING.test(e.title)),
    weight: { latest: weight.latest, goalKg: weight.plan.goalKg, progressPct: weight.progressPct, deltaToPlan: weight.deltaToPlan, pace: weight.pace },
    tasks: { done, total },
  };
}
