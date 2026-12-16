"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { moveEvent } from "@/lib/services";
import { fromBerlin } from "@/lib/time";

/** Termin per Ziehen im Wochenraster verschieben oder in der Länge ändern. */
export async function moveEventAction(id: number, day: string, startMin: number, endMin: number) {
  await requireUser();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
  const [y, m, d] = day.split("-").map(Number);
  const at = (min: number) => fromBerlin(y, m, d, Math.floor(min / 60), min % 60);
  await moveEvent("ui", id, at(Math.max(0, startMin)), at(Math.max(startMin + 15, endMin)));
  revalidatePath("/", "layout");
}
