"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import * as fit from "@/lib/fitness";
import { int, optStr, str } from "@/lib/form";

const refresh = () => revalidatePath("/", "layout");

export async function logWorkoutAction(f: FormData) {
  await requireUser();
  const type = str(f, "type") as fit.WorkoutType;
  const { sets, errors } = fit.parseSets(str(f, "sets"));
  const day = optStr(f, "day") ?? undefined;
  const existing = (await fit.listWorkouts(10)).find((w) => w.day === day && w.type === type);
  if (existing) await fit.addSets("ui", existing.id, sets);
  else await fit.logWorkout("ui", { type, day, note: optStr(f, "note"), durationMin: int(f, "durationMin"), sets });
  refresh();
  if (errors.length) redirect(`/training?fehler=${encodeURIComponent(`Nicht verstanden: ${errors.join("; ")}`)}`);
}

export async function addSetsAction(f: FormData) {
  await requireUser();
  const { sets } = fit.parseSets(str(f, "sets"));
  if (sets.length) await fit.addSets("ui", int(f, "id")!, sets);
  refresh();
}

export async function deleteSetAction(f: FormData) {
  await requireUser();
  await fit.deleteSet("ui", int(f, "id")!);
  refresh();
}

export async function deleteWorkoutAction(f: FormData) {
  await requireUser();
  await fit.deleteWorkout("ui", int(f, "id")!);
  refresh();
}
