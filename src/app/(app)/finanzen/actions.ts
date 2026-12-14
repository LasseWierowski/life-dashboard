"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import * as bank from "@/lib/bank";
import * as fin from "@/lib/finance";
import * as money from "@/lib/money";
import { int, num, optStr, str } from "@/lib/form";

const refresh = () => revalidatePath("/", "layout");
const back = (tab: string, extra: Record<string, string> = {}) => redirect(`/finanzen?${new URLSearchParams({ tab, ...extra })}`);

export async function saveIncomeAction(f: FormData) {
  await requireUser();
  const amount = num(f, "amount");
  if (amount == null) return;
  await fin.upsertIncome("ui", { id: int(f, "id"), name: str(f, "name"), amount, note: optStr(f, "note"), active: str(f, "active") !== "0" });
  refresh();
}

export async function deleteIncomeAction(f: FormData) {
  await requireUser();
  await fin.deleteIncome("ui", int(f, "id")!);
  refresh();
}

export async function saveBudgetAction(f: FormData) {
  await requireUser();
  const value = num(f, "value");
  if (value == null) return;
  await fin.upsertBudget("ui", {
    id: int(f, "id"),
    name: str(f, "name"),
    kind: str(f, "kind"),
    mode: str(f, "mode"),
    value,
    target: f.has("target") ? num(f, "target") : undefined,
    startBalance: f.has("startBalance") ? (num(f, "startBalance") ?? 0) : undefined,
    note: f.has("note") ? optStr(f, "note") : undefined,
  });
  refresh();
}

export async function deleteBudgetAction(f: FormData) {
  await requireUser();
  await fin.deleteBudget("ui", int(f, "id")!);
  refresh();
}

export async function importCsvAction(f: FormData) {
  await requireUser();
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) back("umsaetze", { fehler: "Keine Datei ausgewählt" });
  let msg: string;
  try {
    const rows = fin.parseBankCsv(await (file as File).text());
    const r = await fin.importTransactions("ui", rows, "csv");
    msg = `${r.inserted} neue Umsätze importiert${r.skipped ? `, ${r.skipped} schon vorhanden` : ""}`;
  } catch (e) {
    back("umsaetze", { fehler: (e as Error).message });
    return;
  }
  refresh();
  back("umsaetze", { ok: msg });
}

export async function setCategoryAction(f: FormData) {
  await requireUser();
  await fin.setCategory("ui", int(f, "id")!, optStr(f, "category"), str(f, "learn") !== "0");
  refresh();
}

export async function deleteRuleAction(f: FormData) {
  await requireUser();
  await fin.deleteRule("ui", int(f, "id")!);
  refresh();
}

export async function connectBankAction(f: FormData) {
  await requireUser();
  let url: string;
  try {
    url = await bank.startAuth(str(f, "aspsp"));
  } catch (e) {
    back("bank", { fehler: (e as Error).message });
    return;
  }
  redirect(url);
}

export async function syncBankAction() {
  await requireUser();
  let msg: string;
  try {
    const r = await bank.syncBank("ui");
    msg = `${r.inserted} neue Umsätze seit ${r.since}`;
  } catch (e) {
    back("bank", { fehler: (e as Error).message });
    return;
  }
  refresh();
  back("bank", { ok: msg });
}

export async function disconnectBankAction() {
  await requireUser();
  await bank.disconnect("ui");
  refresh();
  back("bank");
}

// Reisen, Bargeld, Abos, PayPal, Aktien

export async function saveTripAction(f: FormData) {
  await requireUser();
  await money.upsertTrip("ui", { id: int(f, "id"), name: str(f, "name"), startDate: str(f, "startDate"), endDate: optStr(f, "endDate"), budget: num(f, "budget") ?? 0, spent: num(f, "spent") ?? 0, note: optStr(f, "note") });
  refresh();
}

export async function deleteTripAction(f: FormData) {
  await requireUser();
  await money.deleteTrip("ui", int(f, "id")!);
  refresh();
}

export async function logCashAction(f: FormData) {
  await requireUser();
  const amount = num(f, "amount");
  if (!amount) return;
  await money.logCash("ui", { amount, note: optStr(f, "note"), day: optStr(f, "day") ?? undefined, category: optStr(f, "category") });
  refresh();
}

export async function deleteCashAction(f: FormData) {
  await requireUser();
  await money.deleteCash("ui", int(f, "id")!);
  refresh();
}

export async function ignoreAboAction(f: FormData) {
  await requireUser();
  await money.setAboIgnored("ui", str(f, "key"), str(f, "ignored") === "1");
  refresh();
}

export async function importPaypalAction(f: FormData) {
  await requireUser();
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) back("umsaetze", { fehler: "Keine Datei ausgewählt" });
  let msg: string;
  try {
    const r = await money.importPaypal("ui", await (file as File).text());
    msg = `PayPal: ${r.matched} von ${r.rows} Zahlungen zugeordnet, ${r.categorized} neu kategorisiert`;
  } catch (e) {
    back("umsaetze", { fehler: (e as Error).message });
    return;
  }
  refresh();
  back("umsaetze", { ok: msg });
}

export async function saveWatchAction(f: FormData) {
  await requireUser();
  const symbol = str(f, "symbol");
  if (!symbol) return;
  await money.upsertWatch("ui", {
    id: int(f, "id"),
    symbol,
    name: optStr(f, "name"),
    shares: num(f, "shares"),
    buyPrice: num(f, "buyPrice"),
    alertPct: num(f, "alertPct") ?? 5,
    above: num(f, "above"),
    below: num(f, "below"),
  });
  refresh();
}

export async function deleteWatchAction(f: FormData) {
  await requireUser();
  await money.deleteWatch("ui", int(f, "id")!);
  refresh();
}

export async function refreshQuotesAction() {
  await requireUser();
  const n = await money.refreshQuotes();
  refresh();
  back("aktien", { ok: `${n} Kurse aktualisiert` });
}
