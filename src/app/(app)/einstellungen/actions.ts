"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { int, num, str } from "@/lib/form";
import * as nut from "@/lib/nutrition";
import { buildDayPlan } from "@/lib/plan";
import { ACTIVITIES, type Activity, SEXES, type Sex, saveSettings, START_PAGES, type Theme, THEMES } from "@/lib/settings";
import { addItems, createList } from "@/lib/shopping";

const pick = <T extends string>(v: string, all: readonly T[], fallback: T): T => ((all as readonly string[]).includes(v) ? (v as T) : fallback);
const clamp = (v: number | null, lo: number, hi: number, fallback: number) => (v == null ? fallback : Math.min(hi, Math.max(lo, v)));

export async function saveSettingsAction(f: FormData) {
  await requireUser();
  await saveSettings("ui", {
    name: str(f, "name").slice(0, 40),
    theme: pick<Theme>(str(f, "theme"), THEMES, "system"),
    greetByName: f.get("greetByName") != null,
    startPage: pick(str(f, "startPage"), START_PAGES, "/"),
    weeklyReview: f.get("weeklyReview") != null,
    monthlyReview: f.get("monthlyReview") != null,
    sex: pick<Sex>(str(f, "sex"), SEXES, "m"),
    birthYear: int(f, "birthYear"),
    heightCm: num(f, "heightCm"),
    activity: pick<Activity>(
      str(f, "activity"),
      ACTIVITIES.map((a) => a.key),
      "mid",
    ),
    proteinPerKg: clamp(num(f, "proteinPerKg"), 0.8, 4, 2),
    fatShare: clamp(num(f, "fatShare"), 10, 60, 25) / 100,
    mealsPerDay: clamp(int(f, "mealsPerDay"), 2, 5, 4),
  });

  const cur = await nut.getTarget();
  await nut.setTarget("ui", {
    kcal: num(f, "kcal") ?? cur.kcal,
    protein: num(f, "protein") ?? cur.protein,
    fat: num(f, "fat") ?? cur.fat,
    carbs: num(f, "carbs") ?? cur.carbs,
  });

  const plan = await nut.getWeightPlan();
  await nut.setWeightPlan("ui", {
    startKg: num(f, "startKg") ?? plan.startKg,
    startDate: str(f, "startDate") || plan.startDate,
    goalKg: num(f, "goalKg") ?? plan.goalKg,
    rateKgPerMonth: num(f, "rate") ?? plan.rateKgPerMonth,
  });

  revalidatePath("/", "layout");
}

/** Das Ergebnis des Rechners als Tagesziel übernehmen. */
export async function applyCalculationAction(f: FormData) {
  await requireUser();
  await nut.setTarget("ui", {
    kcal: num(f, "kcal") ?? 0,
    protein: num(f, "protein") ?? 0,
    fat: num(f, "fat") ?? 0,
    carbs: num(f, "carbs") ?? 0,
  });
  const rate = num(f, "rate");
  if (rate != null) await nut.setWeightPlan("ui", { rateKgPerMonth: rate });
  revalidatePath("/", "layout");
  redirect("/einstellungen?uebernommen=1");
}

/** Die Zutaten des Tagesplans auf eine neue Einkaufsliste. */
export async function planToShoppingAction(f: FormData) {
  await requireUser();
  const target = { kcal: num(f, "kcal") ?? 0, protein: num(f, "protein") ?? 0, fat: num(f, "fat") ?? 0, carbs: num(f, "carbs") ?? 0 };
  const plan = await buildDayPlan(target, int(f, "meals") ?? 4);
  const items = new Map<string, { quantity: number; unit: string }>();
  const add = (name: string, quantity: number, unit: string) => {
    const cur = items.get(name);
    items.set(name, { quantity: (cur?.quantity ?? 0) + quantity, unit });
  };
  for (const m of plan.meals) {
    if (m.recipe) add(m.recipe.name, m.recipe.servings, "Portionen");
    for (const it of m.items) add(it.name, it.grams, "g");
  }
  if (!items.size) redirect("/einstellungen/rechner");
  const list = await createList("ui", "Tagesplan");
  await addItems(
    "ui",
    list.id,
    [...items].map(([name, { quantity, unit }]) => ({ name, quantity: Math.round(quantity * 100) / 100, unit })),
  );
  revalidatePath("/", "layout");
  redirect(`/einkauf/${list.id}`);
}
