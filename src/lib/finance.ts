// Finanzen: Monatsplan (Einkommen + Budgets in Prozent oder Euro), Umsätze aus CSV oder Bank, Auswertung pro Monat.
// Die Kategorie eines Umsatzes ist der Name eines Budgets oder einer Einkommensquelle (oder eine der Sonderkategorien).
import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, ilike, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { financeBudgets, financeIncomes, financeRules, financeTransactions } from "@/db/schema";
import { type Actor, audit, one } from "./services";
import { berlinParts } from "./time";

export const UNCLEAR = "PayPal (unklar)";
export const TRANSFER = "Umbuchung"; // eigene Konten, zählt nicht als Ausgabe/Einnahme
export const OTHER_IN = "Sonstige Einnahmen";
export const SPECIAL = [UNCLEAR, TRANSFER, OTHER_IN] as const;

type Budget = typeof financeBudgets.$inferSelect;
type Tx = typeof financeTransactions.$inferSelect;
export type TxInput = Pick<Tx, "bookedOn" | "amount"> & Partial<Pick<Tx, "counterparty" | "purpose" | "bookingText" | "balance" | "account">>;

const r2 = (n: number) => Math.round(n * 100) / 100;

// Plan

export async function getPlan() {
  const [incomes, budgets] = await Promise.all([
    db.select().from(financeIncomes).orderBy(asc(financeIncomes.position), asc(financeIncomes.id)),
    db.select().from(financeBudgets).orderBy(asc(financeBudgets.position), asc(financeBudgets.id)),
  ]);
  const income = r2(incomes.filter((i) => i.active).reduce((s, i) => s + i.amount, 0));
  const lines = budgets.map((b) => {
    const monthly = r2(b.mode === "percent" ? (income * b.value) / 100 : b.value);
    return { ...b, monthly, percent: income ? r2((monthly / income) * 100) : 0 };
  });
  const sum = (k: string) => r2(lines.filter((l) => l.kind === k).reduce((s, l) => s + l.monthly, 0));
  const expenses = sum("expense");
  const saving = sum("saving");
  return { incomes, income, budgets: lines, expenses, saving, rest: r2(income - expenses - saving) };
}
export type Plan = Awaited<ReturnType<typeof getPlan>>;

export async function upsertIncome(actor: Actor, input: { id?: number | null; name: string; amount: number; note?: string | null; active?: boolean }) {
  const values = { name: input.name.trim(), amount: input.amount, note: input.note ?? null, active: input.active ?? true };
  if (!values.name) throw new Error("Name fehlt");
  const row = input.id
    ? one(await db.update(financeIncomes).set(values).where(eq(financeIncomes.id, input.id)).returning(), "Einkommen")
    : (await db
        .insert(financeIncomes)
        .values({ ...values, position: 100 })
        .onConflictDoUpdate({ target: financeIncomes.name, set: values })
        .returning())[0];
  await audit(actor, input.id ? "update" : "upsert", "finance_income", row.id, values);
  return row;
}

export async function deleteIncome(actor: Actor, id: number) {
  const row = one(await db.delete(financeIncomes).where(eq(financeIncomes.id, id)).returning(), "Einkommen");
  await audit(actor, "delete", "finance_income", id, { name: row.name });
}

type BudgetInput = { id?: number | null; name: string; kind?: string; mode?: string; value: number; target?: number | null; startBalance?: number; note?: string | null };

export async function upsertBudget(actor: Actor, input: BudgetInput) {
  const name = input.name.trim();
  if (!name) throw new Error("Name fehlt");
  const mode = input.mode === "fixed" ? "fixed" : "percent";
  if (input.value < 0 || (mode === "percent" && input.value > 100)) throw new Error("Ungültiger Wert");
  const values = {
    name,
    kind: input.kind === "saving" ? "saving" : "expense",
    mode,
    value: input.value,
    ...(input.target !== undefined && { target: input.target }),
    ...(input.startBalance !== undefined && { startBalance: input.startBalance }),
    ...(input.note !== undefined && { note: input.note }),
  };
  let row: Budget;
  if (input.id) {
    const old = one(await db.select().from(financeBudgets).where(eq(financeBudgets.id, input.id)), "Budget");
    row = one(await db.update(financeBudgets).set(values).where(eq(financeBudgets.id, input.id)).returning(), "Budget");
    // Umbenennen: Umsätze und Regeln wandern mit.
    if (old.name !== name) {
      await db.update(financeTransactions).set({ category: name }).where(eq(financeTransactions.category, old.name));
      await db.update(financeRules).set({ category: name }).where(eq(financeRules.category, old.name));
    }
  } else {
    row = (await db.insert(financeBudgets).values({ ...values, position: 100 }).onConflictDoUpdate({ target: financeBudgets.name, set: values }).returning())[0];
  }
  await audit(actor, input.id ? "update" : "upsert", "finance_budget", row.id, values);
  return row;
}

export async function deleteBudget(actor: Actor, id: number) {
  const row = one(await db.delete(financeBudgets).where(eq(financeBudgets.id, id)).returning(), "Budget");
  await db.update(financeTransactions).set({ category: null, categorySource: "auto" }).where(eq(financeTransactions.category, row.name));
  await audit(actor, "delete", "finance_budget", id, { name: row.name });
}

export async function categories() {
  const plan = await getPlan();
  return {
    expense: plan.budgets.filter((b) => b.kind === "expense").map((b) => b.name),
    saving: plan.budgets.filter((b) => b.kind === "saving").map((b) => b.name),
    income: plan.incomes.map((i) => i.name),
    special: [...SPECIAL],
  };
}

// Automatische Kategorien (Grundlage: Auswertung der Umsätze 2026). Gelernte Regeln haben Vorrang.

const rx = (...w: string[]) => new RegExp(w.join("|"), "i");
const OUT_RULES: [string, RegExp][] = [
  ["Miete", rx("MIETE /\\*DA", "MIETKONTO")],
  ["Bargeld", rx("AUSZAHLUNG", "GA \\d{8}/")],
  ["Fixkosten & Abos", rx("WOF ", "SKY DEUTSCHLAND", "DISNEYPLUS", "APPLE SERVICES", "APPLE DISTRIBUTION", "MICROSOFT PAYMENTS", "AMZNPRIME", "WOWTV", "HETZNER", "STEAMPOWERED", "SPOTIFY", "NETFLIX", "BEWPARKEN", "RUNDFUNK")],
  ["Essen außer Haus", rx("STUDIERENDENWERK", "TAKEAWAY", "WOLT", "LIEFERANDO", "MCDONALD", "MC DONALD", "BURGER", "D[OÖ]NER", "KEBAB", "PIZZ", "RESTAURANT", "OSTERIA", "MANGO", "BAECKER", "BÄCKER", "BACKWAREN", "BACKMANUFAKTUR", "BACKWERK", "BACKKIOSK", "PRINTEN", "BROTKULTUR", "STARBUCKS", "ESPRESSO", "CAFE", "EISCAFE", "REINEKE FUCHS", "ROONBURG", "CLUB ", "BOOTSHAUS", "JGV", "JUNGGESELLEN", "IRISH PUB", "BARLEYCORN", "GOLDFISCHGLAS", "SPAETI", "KIOSK", "GASTRO", "KFC", "TACO", "WRAP", "SUMUP", "ESSBAR", "SOWISO", "FOOD", "FRIET", "\\bBAR\\b", "POMM", "CREAM", "OAKBERRY", "SAMBROSA", "FLAMINGO", "ATAWICH", "PHILLY", "NAPOL", "CHICKEN", "BEACH", "PACHA", "HORTENSIA", "MUELLE", "LUCA ", "BABAYANI", "GOLDENES HORN")],
  ["Lebensmittel", rx("REWE", "EDEKA", "EDK\\*", "ALDI", "LIDL", "NETTO", "PENNY", "KAUFLAND", "\\bHIT\\b", "ALBERT HEIJN", "S-MART", "\\bSPAR\\d*\\b", "SUPERMERCADO", "BILLA", "LEKKERLAND", "TRINKGUT", "CONVENIENCE", "\\bAH ")],
  ["Tanken & Mobilität", rx("ARAL", "ESSO", "SHELL", "\\bOIL\\b", "TANKSTELLE", "SB[ -]TANK", "\\bJET\\b", "COUCHE-TARD", "Q8", "TOTAL SERVICE", "\\bBP\\b", "FTB STATION", "AUTODOC", "RASTST", "PARK", "UBER", "TAXI", "\\bVOI\\b", "RYDE", "COMUTO", "BAHN", "OVPAY", "TIER ")],
  ["Kleidung & Shopping", rx("H\\+M", "H&M", "\\bHM\\b", "ZARA", "NEW LOOK", "FOOT LOCKER", "DOUGLAS", "HAIR", "DM DROGERIE", "DM-DROGERIE", "ROSSMANN", "MUELLER", "MÜLLER", "APOTHEKE", "IKEA", "AMZN", "AMAZON", "BAUHAUS", "GLOBUS", "MOBAUPLUS", "TEDI", "NANU", "FRESSNAPF", "DEUTSCHE POST", "DUTY FREE", "AQUIS PLAZA", "BLUEBRIXX", "H\\.M\\b")],
  ["Freizeit & Sonstiges", rx("KINO", "EVENTIM", "TICKET", "EISSPORTHALLE", "MEDITERANA", "WASSERSKI", "STADT ", "KREIS", "LANDESHAUPTKASSE", "ABSCHLUSS PER")],
];

const IN_RULES: [string, RegExp][] = [
  ["Gehalt", rx("LOHN", "GEHALT")],
  ["Stipendium", rx("STIPENDIUM")],
];

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const haystack = (t: Pick<Tx, "counterparty" | "purpose" | "bookingText">) => `${norm(t.counterparty)} | ${norm(t.purpose)} | ${norm(t.bookingText)}`;

type Known = Awaited<ReturnType<typeof categories>>;
type Rule = { pattern: string; category: string };

export function autoCategory(t: TxInput, rules: Rule[], known: Known): { category: string | null; source: "auto" | "rule" } {
  const h = haystack({ counterparty: t.counterparty ?? null, purpose: t.purpose ?? null, bookingText: t.bookingText ?? null }).toLowerCase();
  const rule = rules.find((r) => h.includes(r.pattern));
  if (rule) return { category: rule.category, source: "rule" };
  const pick = (name: string) => (known.expense.includes(name) || known.saving.includes(name) || known.income.includes(name) ? name : null);
  if (t.amount >= 0) {
    if (/scalable|einzahlung/i.test(h)) return { category: TRANSFER, source: "auto" };
    for (const [name, re] of IN_RULES) if (re.test(h)) return { category: pick(name) ?? OTHER_IN, source: "auto" };
    if (/^paypal\b/i.test(norm(t.counterparty))) return { category: OTHER_IN, source: "auto" };
    return { category: null, source: "auto" };
  }
  for (const [name, re] of OUT_RULES) if (re.test(h)) return { category: pick(name), source: "auto" };
  if (/paypal/i.test(h)) return { category: UNCLEAR, source: "auto" };
  return { category: null, source: "auto" };
}

// Import

/** CSV-Zeile mit Anführungszeichen-Unterstützung zerlegen. */
function splitCsv(line: string, sep: string) {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"' && cur === "") quoted = true;
    else if (c === sep) {
      out.push(cur);
      cur = "";
    }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const deNum = (s: string | undefined) => {
  const v = (s ?? "").trim().replace(/\./g, "").replace(",", ".");
  return v && !isNaN(Number(v)) ? Number(v) : null;
};
const deDate = (s: string | undefined) => {
  const m = (s ?? "").trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

/** Umsatzexport der VR-Banken (Semikolon, deutsches Zahlenformat). Andere Formate werfen einen Fehler. */
export function parseBankCsv(raw: string): TxInput[] {
  const text = raw
    .replace(/^\uFEFF/, "")
    // Der VR-Export kaputtet Apostrophe zu `&#39";` (zusätzliches Feld).
    .replace(/&#39";/g, "'")
    .replace(/&#39;/g, "'");
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) throw new Error("Datei ist leer");
  const head = splitCsv(lines[0], ";").map((h) => h.trim());
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const c = {
    date: col("Buchungstag"),
    amount: col("Betrag"),
    name: col("Name Zahlungsbeteiligter", "Beguenstigter/Zahlungspflichtiger"),
    purpose: col("Verwendungszweck"),
    text: col("Buchungstext"),
    balance: col("Saldo nach Buchung"),
    account: col("IBAN Auftragskonto", "Auftragskonto"),
  };
  if (c.date < 0 || c.amount < 0) throw new Error("Unbekanntes CSV-Format: Spalten „Buchungstag“ und „Betrag“ fehlen");
  const rows: TxInput[] = [];
  for (const line of lines.slice(1)) {
    const f = splitCsv(line, ";");
    const bookedOn = deDate(f[c.date]);
    const amount = deNum(f[c.amount]);
    if (!bookedOn || amount == null) continue;
    const get = (i: number) => (i >= 0 ? norm(f[i]) || null : null);
    rows.push({ bookedOn, amount, counterparty: get(c.name), purpose: get(c.purpose), bookingText: get(c.text), balance: deNum(f[c.balance]), account: get(c.account) });
  }
  return rows;
}

/** Fingerabdruck gegen doppelte Importe. `n` zählt gleiche Buchungen am selben Tag hoch. */
const txHash = (t: TxInput, n: number) =>
  createHash("sha256")
    .update([t.account ?? "", t.bookedOn, t.amount.toFixed(2), norm(t.counterparty).toLowerCase(), norm(t.purpose).toLowerCase().slice(0, 60), n].join("|"))
    .digest("hex");

export async function importTransactions(actor: Actor, rows: TxInput[], source: "csv" | "bank") {
  const [rules, known] = await Promise.all([db.select().from(financeRules), categories()]);
  const seen = new Map<string, number>();
  const values = rows.map((t) => {
    const base = txHash(t, 0);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const { category, source: categorySource } = autoCategory(t, rules, known);
    return { ...t, category, categorySource, source, hash: n ? txHash(t, n) : base };
  });
  let inserted = 0;
  for (let i = 0; i < values.length; i += 500) {
    const res = await db.insert(financeTransactions).values(values.slice(i, i + 500)).onConflictDoNothing().returning({ id: financeTransactions.id });
    inserted += res.length;
  }
  await audit(actor, "import", "finance_transactions", null, { source, rows: rows.length, inserted });
  return { rows: rows.length, inserted, skipped: rows.length - inserted };
}

// Umsätze

export async function listTransactions(opts: { month?: string; category?: string | null; q?: string; limit?: number } = {}) {
  const where = [];
  if (opts.month) {
    const { from, to } = monthRange(opts.month);
    where.push(gte(financeTransactions.bookedOn, from), lt(financeTransactions.bookedOn, to));
  }
  if (opts.category === null || opts.category === "") where.push(isNull(financeTransactions.category));
  else if (opts.category) where.push(eq(financeTransactions.category, opts.category));
  if (opts.q) where.push(or(ilike(financeTransactions.counterparty, `%${opts.q}%`), ilike(financeTransactions.purpose, `%${opts.q}%`)));
  return db
    .select()
    .from(financeTransactions)
    .where(and(...where))
    .orderBy(desc(financeTransactions.bookedOn), desc(financeTransactions.id))
    .limit(opts.limit ?? 500);
}

/** Gegenseiten, die zu allgemein sind, um daraus eine Regel zu lernen (Zahlungsdienstleister). */
const GENERIC = /^(paypal|dz bank|adyen|payone|sumup|nexi|first data|lastschrift aus kartenzahlung|$)/i;

/**
 * Kategorie setzen. Mit `learn` merkt sich das Dashboard die Gegenseite und ordnet alle
 * automatisch kategorisierten Umsätze derselben Gegenseite mit um.
 */
export async function setCategory(actor: Actor, id: number, category: string | null, learn = true) {
  const tx = one(await db.update(financeTransactions).set({ category, categorySource: "manual" }).where(eq(financeTransactions.id, id)).returning(), "Umsatz");
  let applied = 0;
  const pattern = norm(tx.counterparty).toLowerCase();
  if (learn && category && pattern.length >= 3 && !GENERIC.test(pattern)) {
    await db.insert(financeRules).values({ pattern, category }).onConflictDoUpdate({ target: financeRules.pattern, set: { category } });
    const res = await db
      .update(financeTransactions)
      .set({ category, categorySource: "rule" })
      .where(and(ilike(financeTransactions.counterparty, pattern), sql`${financeTransactions.categorySource} <> 'manual'`, sql`sign(${financeTransactions.amount}) = sign(${tx.amount})`))
      .returning({ id: financeTransactions.id });
    applied = res.length;
  }
  await audit(actor, "categorize", "finance_transaction", id, { category, learn, applied });
  return { transaction: tx, alsoUpdated: applied };
}

export async function listRules() {
  return db.select().from(financeRules).orderBy(asc(financeRules.pattern));
}

export async function deleteRule(actor: Actor, id: number) {
  const r = one(await db.delete(financeRules).where(eq(financeRules.id, id)).returning(), "Regel");
  await audit(actor, "delete", "finance_rule", id, r);
}

// Auswertung

export const currentMonth = () => {
  const p = berlinParts(new Date());
  return `${p.year}-${String(p.month).padStart(2, "0")}`;
};
export const shiftMonth = (m: string, d: number) => {
  const [y, mo] = m.split("-").map(Number);
  const t = new Date(Date.UTC(y, mo - 1 + d, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
};
export const monthRange = (m: string) => ({ from: `${m}-01`, to: `${shiftMonth(m, 1)}-01` });
export const isMonth = (s: unknown): s is string => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** Ist-Werte eines Monats gegen den Plan. Sparbeträge zählen über Umsätze mit der Kategorie des Topfs (Überweisung aufs Sparkonto). */
export async function monthOverview(month = currentMonth()) {
  const { from, to } = monthRange(month);
  const [plan, byCat, totals, last] = await Promise.all([
    getPlan(),
    db
      .select({ category: financeTransactions.category, sum: sql<number>`sum(${financeTransactions.amount})`.mapWith(Number), count: sql<number>`count(*)`.mapWith(Number) })
      .from(financeTransactions)
      .where(and(gte(financeTransactions.bookedOn, from), lt(financeTransactions.bookedOn, to)))
      .groupBy(financeTransactions.category),
    db
      .select({
        count: sql<number>`count(*)`.mapWith(Number),
        uncategorized: sql<number>`count(*) filter (where ${financeTransactions.category} is null)`.mapWith(Number),
      })
      .from(financeTransactions)
      .where(and(gte(financeTransactions.bookedOn, from), lt(financeTransactions.bookedOn, to))),
    db.select({ bookedOn: financeTransactions.bookedOn, balance: financeTransactions.balance }).from(financeTransactions).orderBy(desc(financeTransactions.bookedOn), asc(financeTransactions.id)).limit(1),
  ]);
  const cat = new Map(byCat.map((r) => [r.category ?? "", r]));
  const spent = (name: string) => r2(-(cat.get(name)?.sum ?? 0));
  const budgets = plan.budgets.map((b) => ({ ...b, actual: spent(b.name), count: cat.get(b.name)?.count ?? 0 }));
  const incomes = plan.incomes.map((i) => ({ ...i, actual: r2(cat.get(i.name)?.sum ?? 0) }));
  const planned = new Set([...plan.budgets.map((b) => b.name), ...plan.incomes.map((i) => i.name), TRANSFER]);
  const other = byCat.filter((r) => !planned.has(r.category ?? "")).map((r) => ({ category: r.category ?? "Ohne Kategorie", sum: r2(r.sum), count: r.count }));
  const [flow] = await db
    .select({
      inflow: sql<number>`coalesce(sum(${financeTransactions.amount}) filter (where ${financeTransactions.amount} > 0), 0)`.mapWith(Number),
      outflow: sql<number>`coalesce(-sum(${financeTransactions.amount}) filter (where ${financeTransactions.amount} < 0), 0)`.mapWith(Number),
    })
    .from(financeTransactions)
    .where(and(gte(financeTransactions.bookedOn, from), lt(financeTransactions.bookedOn, to), sql`coalesce(${financeTransactions.category}, '') <> ${TRANSFER}`));
  const savedActual = r2(budgets.filter((b) => b.kind === "saving").reduce((s, b) => s + b.actual, 0));
  return {
    month,
    plan,
    incomes,
    budgets,
    other,
    inflow: r2(flow?.inflow ?? 0),
    outflow: r2(flow?.outflow ?? 0),
    savedActual,
    count: totals[0]?.count ?? 0,
    uncategorized: totals[0]?.uncategorized ?? 0,
    balance: last[0] ? { on: last[0].bookedOn, amount: last[0].balance } : null,
  };
}

/** Einnahmen und Ausgaben der letzten `n` Monate (ohne Umbuchungen). */
export async function history(n = 12, until = currentMonth()) {
  const from = monthRange(shiftMonth(until, -(n - 1))).from;
  const to = monthRange(until).to;
  const rows = await db
    .select({
      month: sql<string>`to_char(${financeTransactions.bookedOn}, 'YYYY-MM')`,
      inflow: sql<number>`coalesce(sum(${financeTransactions.amount}) filter (where ${financeTransactions.amount} > 0), 0)`.mapWith(Number),
      outflow: sql<number>`coalesce(-sum(${financeTransactions.amount}) filter (where ${financeTransactions.amount} < 0), 0)`.mapWith(Number),
    })
    .from(financeTransactions)
    .where(and(gte(financeTransactions.bookedOn, from), lt(financeTransactions.bookedOn, to), sql`coalesce(${financeTransactions.category}, '') <> ${TRANSFER}`))
    .groupBy(sql`1`);
  const map = new Map(rows.map((r) => [r.month, r]));
  return Array.from({ length: n }, (_, i) => {
    const m = shiftMonth(until, i - (n - 1));
    const r = map.get(m);
    return { month: m, inflow: r2(r?.inflow ?? 0), outflow: r2(r?.outflow ?? 0) };
  });
}

/** Stand der Spartöpfe: Startbetrag + alle Überweisungen mit der Kategorie des Topfs. */
export async function pots() {
  const plan = await getPlan();
  const saving = plan.budgets.filter((b) => b.kind === "saving");
  const sums = await db
    .select({ category: financeTransactions.category, sum: sql<number>`-sum(${financeTransactions.amount})`.mapWith(Number) })
    .from(financeTransactions)
    .where(sql`${financeTransactions.category} in (${sql.join(saving.length ? saving.map((s) => sql`${s.name}`) : [sql`''`], sql`, `)})`)
    .groupBy(financeTransactions.category);
  const m = new Map(sums.map((s) => [s.category, s.sum]));
  return saving.map((b) => {
    const balance = r2(b.startBalance + (m.get(b.name) ?? 0));
    const monthsLeft = b.target && b.monthly > 0 ? Math.max(0, Math.ceil((b.target - balance) / b.monthly)) : null;
    return { id: b.id, name: b.name, note: b.note, monthly: b.monthly, target: b.target, balance, monthsLeft };
  });
}

export async function lastImport() {
  const [row] = await db
    .select({ max: sql<string | null>`max(${financeTransactions.bookedOn})`, count: sql<number>`count(*)`.mapWith(Number) })
    .from(financeTransactions);
  return row;
}

/** Automatisch vergebene Kategorien neu berechnen (z. B. nach neuen Regeln). Manuelle Zuordnungen bleiben. */
export async function recategorize(actor: Actor) {
  const [rules, known] = await Promise.all([db.select().from(financeRules), categories()]);
  const rows = await db.select().from(financeTransactions).where(sql`${financeTransactions.categorySource} <> 'manual'`);
  let changed = 0;
  for (const t of rows) {
    const { category, source } = autoCategory(t, rules, known);
    if (category !== t.category || source !== t.categorySource) {
      await db.update(financeTransactions).set({ category, categorySource: source }).where(eq(financeTransactions.id, t.id));
      changed++;
    }
  }
  await audit(actor, "recategorize", "finance_transactions", null, { changed });
  return { checked: rows.length, changed };
}

/** Lesbarer Name: bei Zahlungsdienstleistern der Händler aus dem Verwendungszweck. */
export function displayName(t: Pick<Tx, "counterparty" | "purpose" | "bookingText">) {
  const party = norm(t.counterparty);
  const purpose = norm(t.purpose);
  const pp = (purpose.match(/\[PayPal: ([^,\]]+)/)?.[1] ?? purpose.match(/Ihr Einkauf bei ([^,]+?)(?:,|\s+EREF)/i)?.[1])?.trim();
  if (/paypal/i.test(party)) return pp ? `${pp} (PayPal)` : "PayPal";
  if (party && !GENERIC.test(party.toLowerCase())) return party;
  const merchant = purpose
    .split(/\/| {2,}| (?:DEU|NLD|ESP|HRV|AUT|BEL|FRA) | EUR \d/)[0]
    ?.replace(/^(SumUp|SPC|UZR|EDK|LS|CCV|BCK|NYX|Zettle_)\s*\*\s*/i, "")
    .trim();
  return merchant || party || norm(t.bookingText) || "Unbekannt";
}
