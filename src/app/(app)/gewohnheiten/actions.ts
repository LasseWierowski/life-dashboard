"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import * as fit from "@/lib/fitness";
import { int, num, optStr, str } from "@/lib/form";

const refresh = () => revalidatePath("/", "layout");

export async function habitStepAction(f: FormData) {
  await requireUser();
  const h = await fit.findHabit(int(f, "id")!);
  if (!h) return;
  const dir = str(f, "dir") === "-1" ? -1 : 1;
  const day = optStr(f, "day") ?? undefined;
  if (h.unit) await fit.logHabit("ui", h.id, dir * h.step, { mode: "add", day });
  else await fit.logHabit("ui", h.id, dir > 0 ? 1 : 0, { mode: "set", day });
  refresh();
}

export async function habitSetAction(f: FormData) {
  await requireUser();
  const v = num(f, "value");
  if (v == null) return;
  await fit.logHabit("ui", int(f, "id")!, v, { mode: "set", day: optStr(f, "day") ?? undefined });
  refresh();
}

export async function saveHabitAction(f: FormData) {
  await requireUser();
  const name = str(f, "name");
  if (!name) return;
  await fit.upsertHabit("ui", { id: int(f, "id"), name, unit: optStr(f, "unit"), target: num(f, "target") ?? 1, step: num(f, "step") ?? 1, remindAt: optStr(f, "remindAt"), active: str(f, "active") !== "0" });
  refresh();
}

export async function deleteHabitAction(f: FormData) {
  await requireUser();
  await fit.deleteHabit("ui", int(f, "id")!);
  refresh();
}
