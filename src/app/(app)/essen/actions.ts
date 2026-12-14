"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { int, num, optStr, str } from "@/lib/form";
import * as plan from "@/lib/mealplan";
import * as nut from "@/lib/nutrition";
import * as shop from "@/lib/shopping";
import { dayKey, fromBerlin } from "@/lib/time";

const refresh = () => revalidatePath("/", "layout");

const slotOf = async (f: FormData) => {
  const s = str(f, "slot");
  return (nut.SLOTS as readonly string[]).includes(s) ? (s as nut.Slot) : nut.defaultSlot();
};

/** Für vergangene/zukünftige Tage wird um 12:00 geloggt, für heute jetzt. */
function eatenAt(f: FormData) {
  const day = str(f, "day");
  if (!day || day === dayKey(new Date())) return undefined;
  const [y, m, d] = day.split("-").map(Number);
  return fromBerlin(y, m, d, 12);
}

export async function logFoodAction(f: FormData) {
  await requireUser();
  await nut.logMeal("ui", { slot: await slotOf(f), foodId: int(f, "foodId")!, grams: num(f, "grams") ?? undefined, eatenAt: eatenAt(f) });
  refresh();
}

export async function logOffFoodAction(f: FormData) {
  await requireUser();
  const food = await nut.importOffFood("ui", str(f, "barcode"));
  await nut.logMeal("ui", { slot: await slotOf(f), foodId: food.id, grams: num(f, "grams") ?? undefined, eatenAt: eatenAt(f) });
  refresh();
}

export async function logRecipeAction(f: FormData) {
  await requireUser();
  await nut.logMeal("ui", { slot: await slotOf(f), recipeId: int(f, "recipeId")!, servings: num(f, "servings") ?? 1, eatenAt: eatenAt(f) });
  refresh();
}

export async function logQuickAction(f: FormData) {
  await requireUser();
  const kcal = num(f, "kcal");
  if (!kcal) return;
  await nut.logMeal("ui", { slot: await slotOf(f), label: str(f, "label") || "Snack", kcal, protein: num(f, "protein") ?? 0, eatenAt: eatenAt(f) });
  refresh();
}

/** Vorschlag aus der Heute-Karte direkt loggen. */
export async function logSuggestionAction(f: FormData) {
  await requireUser();
  const id = int(f, "id")!;
  const slot = nut.defaultSlot();
  if (str(f, "kind") === "recipe") await nut.logMeal("ui", { slot, recipeId: id, servings: 1 });
  else await nut.logMeal("ui", { slot, foodId: id });
  refresh();
}

export async function deleteMealAction(f: FormData) {
  await requireUser();
  await nut.deleteMealLog("ui", int(f, "id")!);
  refresh();
}

export async function createFoodAction(f: FormData) {
  await requireUser();
  const name = str(f, "name");
  const kcal = num(f, "kcal");
  if (!name || kcal == null) return;
  await nut.createFood("ui", {
    name,
    brand: optStr(f, "brand"),
    kcal,
    protein: num(f, "protein") ?? 0,
    fat: num(f, "fat") ?? 0,
    carbs: num(f, "carbs") ?? 0,
    portionG: num(f, "portionG"),
  });
  refresh();
}

export async function setTargetsAction(f: FormData) {
  await requireUser();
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
  refresh();
}

export async function logWeightAction(f: FormData) {
  await requireUser();
  const kg = num(f, "kg");
  if (!kg) return;
  await nut.logWeight("ui", { kg, date: str(f, "date") || undefined });
  refresh();
}

export async function deleteWeightAction(f: FormData) {
  await requireUser();
  await nut.deleteWeight("ui", str(f, "date"));
  refresh();
}

// Rezepte

export async function createRecipeAction(f: FormData) {
  await requireUser();
  const name = str(f, "name");
  if (!name) return;
  const recipe = await nut.createRecipe("ui", { name, servings: num(f, "servings") ?? 1 });
  refresh();
  redirect(`/essen/rezepte/${recipe.id}`);
}

export async function updateRecipeAction(f: FormData) {
  await requireUser();
  await nut.updateRecipe("ui", int(f, "id")!, { name: str(f, "name"), servings: num(f, "servings") ?? 1, notes: optStr(f, "notes") });
  refresh();
}

export async function deleteRecipeAction(f: FormData) {
  await requireUser();
  await nut.deleteRecipe("ui", int(f, "id")!);
  refresh();
  redirect("/essen#rezepte");
}

export async function addRecipeItemAction(f: FormData) {
  await requireUser();
  const foodId = int(f, "foodId");
  const grams = num(f, "grams");
  if (!foodId || !grams) return;
  await nut.addRecipeItem("ui", int(f, "recipeId")!, { foodId, grams });
  refresh();
}

export async function updateRecipeItemAction(f: FormData) {
  await requireUser();
  const grams = num(f, "grams");
  if (!grams) return;
  await nut.updateRecipeItem("ui", int(f, "id")!, grams);
  refresh();
}

export async function removeRecipeItemAction(f: FormData) {
  await requireUser();
  await nut.removeRecipeItem("ui", int(f, "id")!);
  refresh();
}

export async function recipeToListAction(f: FormData) {
  await requireUser();
  const res = await shop.recipeToShoppingList("ui", int(f, "recipeId")!, num(f, "servings") ?? undefined, int(f, "listId"));
  refresh();
  redirect(`/einkauf/${res.listId}`);
}

export async function recipePhotoAction(f: FormData) {
  await requireUser();
  const id = int(f, "id")!;
  const photo = f.get("photo");
  if (str(f, "remove") === "1") await nut.setRecipeImage("ui", id, null);
  else if (photo instanceof File && photo.size > 0) await nut.setRecipeImage("ui", id, Buffer.from(await photo.arrayBuffer()));
  refresh();
}

// Wochenplan

export async function proposeWeekAction(f: FormData) {
  await requireUser();
  try {
    await plan.proposeWeek("ui", String(f.get("monday")));
  } catch (e) {
    redirect(`/essen/woche?von=${f.get("monday")}&fehler=${encodeURIComponent((e as Error).message)}`);
  }
  revalidatePath("/", "layout");
}

export async function addPlanEntryAction(f: FormData) {
  await requireUser();
  const recipeId = Number(f.get("recipeId"));
  if (!recipeId) return;
  await plan.addPlanEntry("ui", { day: String(f.get("day")), slot: String(f.get("slot")) as nut.Slot, recipeId, servings: Number(String(f.get("servings") || "1").replace(",", ".")) || 1 });
  revalidatePath("/", "layout");
}

export async function removePlanEntryAction(f: FormData) {
  await requireUser();
  await plan.removePlanEntry("ui", Number(f.get("id")));
  revalidatePath("/", "layout");
}

export async function logPlannedAction(f: FormData) {
  await requireUser();
  await plan.logPlanned("ui", Number(f.get("id")));
  revalidatePath("/", "layout");
}

export async function weekToShoppingAction(f: FormData) {
  await requireUser();
  const list = await plan.weekToShopping("ui", String(f.get("monday")));
  revalidatePath("/", "layout");
  redirect(`/einkauf/${list.id}`);
}
