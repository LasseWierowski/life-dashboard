"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAlerts, setRule } from "@/lib/alerts";
import { requireUser } from "@/lib/auth";
import { setCoach } from "@/lib/coach";
import { int, num, str } from "@/lib/form";
import { notify } from "@/lib/telegram";

const refresh = () => revalidatePath("/", "layout");

export async function toggleRuleAction(f: FormData) {
  await requireUser();
  await setRule("ui", str(f, "key"), { enabled: str(f, "enabled") === "1" });
  refresh();
}

export async function saveRuleParamsAction(f: FormData) {
  await requireUser();
  const params: Record<string, number> = {};
  for (const [k] of f.entries()) if (k.startsWith("p_")) {
    const v = num(f, k);
    if (v != null) params[k.slice(2)] = v;
  }
  await setRule("ui", str(f, "key"), { params });
  refresh();
}

export async function runAlertsAction() {
  await requireUser();
  const r = await runAlerts((kind, body) => notify(kind, body).catch(() => false));
  refresh();
  redirect(`/alerts?ok=${encodeURIComponent(`${r.checked} Regeln geprüft, ${r.created} neue Hinweise, ${r.sent} verschickt${r.errors.length ? `. Fehler: ${r.errors.join("; ")}` : ""}`)}`);
}

export async function saveCoachAction(f: FormData) {
  await requireUser();
  const days = f.getAll("weighDays").map((d) => Number(d)).filter((d) => d >= 0 && d <= 6);
  await setCoach("ui", {
    enabled: str(f, "enabled") === "1",
    maxPerDay: int(f, "maxPerDay") ?? 6,
    margin: int(f, "margin") ?? 300,
    weighDays: days,
    ...(str(f, "resume") === "1" ? { pausedUntil: null } : {}),
  });
  refresh();
}
