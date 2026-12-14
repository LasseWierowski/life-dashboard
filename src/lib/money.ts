// Finanz-Extras: Bargeld, Reisen, Abo-Erkennung, PayPal-Import, Aktien-Watchlist.
import { and, asc, desc, eq, gte, lt, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { cashEntries, financeRules, financeTransactions, settings, stockPrices, trips, watchlist } from "@/db/schema";
import * as fin from "./finance";
import { type Actor, audit, one } from "./services";
import { dayKey } from "./time";

const r2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// Bargeld

export async function logCash(actor: Actor, input: { amount: number; note?: string | null; day?: string; category?: string | null }) {
  if (!(input.amount > 0)) throw new Error("Betrag muss größer als 0 sein");
  let category = input.category ?? null;
  if (!category && input.note) {
    const [rules, known] = await Promise.all([db.select().from(financeRules), fin.categories()]);
    category = fin.autoCategory({ bookedOn: dayKey(new Date()), amount: -input.amount, purpose: input.note }, rules, known).category;
    if (category === "Bargeld") category = null;
  }
  const [row] = await db.insert(cashEntries).values({ spentOn: input.day ?? dayKey(new Date()), amount: r2(input.amount), note: input.note?.trim() || null, category }).returning();
  await audit(actor, "create", "cash_entry", row.id, input);
  return row;
}

export async function deleteCash(actor: Actor, id: number) {
  one(await db.delete(cashEntries).where(eq(cashEntries.id, id)).returning(), "Bargeld-Eintrag");
  await audit(actor, "delete", "cash_entry", id);
}

/** Abgehoben (Kategorie Bargeld) gegen per Telegram/Hand notierte Barausgaben. */
export async function cashMonth(month = fin.currentMonth()) {
  const { from, to } = fin.monthRange(month);
  const [entries, [w]] = await Promise.all([
    db.select().from(cashEntries).where(and(gte(cashEntries.spentOn, from), lt(cashEntries.spentOn, to))).orderBy(desc(cashEntries.spentOn), desc(cashEntries.id)),
    db
      .select({ sum: sql<number>`coalesce(-sum(${financeTransactions.amount}), 0)`.mapWith(Number) })
      .from(financeTransactions)
      .where(and(eq(financeTransactions.category, "Bargeld"), gte(financeTransactions.bookedOn, from), lt(financeTransactions.bookedOn, to))),
  ]);
  const spent = r2(entries.reduce((s, e) => s + e.amount, 0));
  const byCategory = new Map<string, number>();
  for (const e of entries) byCategory.set(e.category ?? "Sonstiges", r2((byCategory.get(e.category ?? "Sonstiges") ?? 0) + e.amount));
  return { month, withdrawn: r2(w?.sum ?? 0), spent, unexplained: r2(Math.max(0, (w?.sum ?? 0) - spent)), entries, byCategory: [...byCategory].map(([category, sum]) => ({ category, sum })) };
}

// Reisen

export type TripInput = { id?: number | null; name: string; startDate: string; endDate?: string | null; budget?: number; spent?: number; note?: string | null };

export async function upsertTrip(actor: Actor, input: TripInput) {
  const values = { name: input.name.trim(), startDate: input.startDate, endDate: input.endDate || null, budget: input.budget ?? 0, spent: input.spent ?? 0, note: input.note?.trim() || null };
  const [row] = input.id ? await db.update(trips).set(values).where(eq(trips.id, input.id)).returning() : await db.insert(trips).values(values).returning();
  if (!row) throw new Error("Reise nicht gefunden");
  await audit(actor, input.id ? "update" : "create", "trip", row.id, values);
  return row;
}

export async function deleteTrip(actor: Actor, id: number) {
  one(await db.delete(trips).where(eq(trips.id, id)).returning(), "Reise");
  await audit(actor, "delete", "trip", id);
}

/**
 * Reisen gegen den Urlaubstopf: Für jede kommende Reise wird hochgerechnet, was bis zum Start
 * im Topf liegt (Stand + monatliche Sparrate), abzüglich der Reisen davor.
 */
export async function tripOverview(today = dayKey(new Date())) {
  const [list, potList] = await Promise.all([db.select().from(trips).orderBy(asc(trips.startDate)), fin.pots()]);
  const pot = potList.find((p) => /urlaub|reise/i.test(p.name)) ?? null;
  let committed = 0;
  const upcoming = list
    .filter((t) => (t.endDate ?? t.startDate) >= today)
    .map((t) => {
      const open = r2(Math.max(0, t.budget - t.spent));
      const months = Math.max(0, daysBetween(today, t.startDate) / 30.44);
      const projected = pot ? r2(pot.balance + pot.monthly * Math.floor(months) - committed) : null;
      committed += open;
      return { ...t, open, daysUntil: daysBetween(today, t.startDate), projected, covered: projected == null ? null : projected >= open, gap: projected == null ? null : r2(Math.max(0, open - projected)) };
    });
  return { pot, upcoming, past: list.filter((t) => (t.endDate ?? t.startDate) < today).reverse(), openTotal: r2(upcoming.reduce((s, t) => s + t.open, 0)) };
}

// Abo-Erkennung

const ABO_IGNORE = "abo_ignore";
const NO_ABO = new Set(["Miete", "Bargeld", "Lebensmittel", "Tanken & Mobilität", fin.TRANSFER]);

export async function ignoredAbos(): Promise<string[]> {
  const [row] = await db.select().from(settings).where(eq(settings.key, ABO_IGNORE));
  return row ? JSON.parse(row.value) : [];
}

export async function setAboIgnored(actor: Actor, key: string, ignored: boolean) {
  const list = new Set(await ignoredAbos());
  if (ignored) list.add(key);
  else list.delete(key);
  const value = JSON.stringify([...list]);
  await db.insert(settings).values({ key: ABO_IGNORE, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  await audit(actor, ignored ? "ignore" : "unignore", "subscription", null, { key });
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};

export type Subscription = {
  key: string;
  name: string;
  amount: number;
  interval: "monatlich" | "vierteljährlich" | "jährlich";
  monthly: number;
  first: string;
  last: string;
  next: string;
  count: number;
  category: string | null;
  active: boolean;
  ignored: boolean;
};

/** Wiederkehrende Abbuchungen mit (fast) gleichem Betrag in festem Rhythmus. */
export async function subscriptions(today = dayKey(new Date())): Promise<Subscription[]> {
  const since = dayKey(new Date(Date.parse(today) - 400 * DAY));
  const [rows, ignored, plan] = await Promise.all([
    db.select().from(financeTransactions).where(and(gte(financeTransactions.bookedOn, since), lt(financeTransactions.amount, 0))).orderBy(asc(financeTransactions.bookedOn)),
    ignoredAbos(),
    fin.getPlan(),
  ]);
  const savings = new Set(plan.budgets.filter((b) => b.kind === "saving").map((b) => b.name));
  const groups = new Map<string, typeof rows>();
  for (const t of rows) {
    if (t.category && (NO_ABO.has(t.category) || savings.has(t.category))) continue;
    const name = fin.displayName(t);
    const key = name.toLowerCase().replace(/[\d*#./-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const out: Subscription[] = [];
  for (const [key, txs] of groups) {
    if (txs.length < 2) continue;
    const amounts = txs.map((t) => -t.amount);
    const med = median(amounts);
    const similar = txs.filter((t) => Math.abs(-t.amount - med) <= Math.max(1, med * 0.15));
    if (similar.length < 2) continue;
    const gaps = similar.slice(1).map((t, i) => daysBetween(similar[i].bookedOn, t.bookedOn)).filter((g) => g > 5);
    if (!gaps.length) continue;
    const gap = median(gaps);
    const interval = gap >= 25 && gap <= 36 ? "monatlich" : gap >= 85 && gap <= 96 ? "vierteljährlich" : gap >= 350 && gap <= 380 ? "jährlich" : null;
    if (!interval) continue;
    if (interval === "monatlich" && similar.length < 3) continue;
    const consistent = gaps.filter((g) => Math.abs(g - gap) <= (interval === "monatlich" ? 6 : 15)).length / gaps.length;
    if (consistent < 0.7) continue;
    const lastTx = similar.at(-1)!;
    const amount = r2(-lastTx.amount);
    const days = interval === "monatlich" ? 30.44 : interval === "vierteljährlich" ? 91.3 : 365.25;
    const next = dayKey(new Date(Date.parse(lastTx.bookedOn) + Math.round(days) * DAY));
    out.push({
      key,
      name: fin.displayName(lastTx),
      amount,
      interval,
      monthly: r2((amount * 30.44) / days),
      first: similar[0].bookedOn,
      last: lastTx.bookedOn,
      next,
      count: similar.length,
      category: lastTx.category,
      active: daysBetween(lastTx.bookedOn, today) <= days * 1.5,
      ignored: ignored.includes(key),
    });
  }
  return out.sort((a, b) => Number(b.active) - Number(a.active) || b.monthly - a.monthly);
}

// PayPal-CSV: unklare PayPal-Abbuchungen der Bank dem echten Händler zuordnen

function parseCsvLine(line: string, sep: string) {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const deNum = (s: string) => Number(s.replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
const deDate = (s: string) => {
  const m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/) ?? null;
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

export type PaypalRow = { date: string; name: string; amount: number; item: string | null; status: string; type: string };

export function parsePaypalCsv(raw: string): PaypalRow[] {
  const lines = raw.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error("Die Datei ist leer.");
  const head = lines[0];
  const sep = [",", ";", "\t"].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const cols = parseCsvLine(head, sep).map((c) => c.toLowerCase());
  const idx = (...names: string[]) => cols.findIndex((c) => names.includes(c));
  const iDate = idx("datum", "date");
  const iName = idx("name");
  const iGross = idx("brutto", "gross");
  const iStatus = idx("status");
  const iType = idx("typ", "type", "beschreibung", "description");
  const iCur = idx("währung", "currency");
  const iItem = idx("artikelbezeichnung", "item title", "betreff", "subject");
  if (iDate < 0 || iName < 0 || iGross < 0) throw new Error("Das sieht nicht nach einem PayPal-Export aus (Spalten Datum, Name, Brutto fehlen).");
  const rows: PaypalRow[] = [];
  for (const l of lines.slice(1)) {
    const c = parseCsvLine(l, sep);
    const date = deDate(c[iDate] ?? "");
    const amount = deNum(c[iGross] ?? "");
    if (!date || !Number.isFinite(amount)) continue;
    if (iCur >= 0 && c[iCur] && c[iCur] !== "EUR") continue;
    rows.push({ date, name: c[iName] ?? "", amount, item: iItem >= 0 ? c[iItem] || null : null, status: iStatus >= 0 ? c[iStatus] ?? "" : "", type: iType >= 0 ? c[iType] ?? "" : "" });
  }
  return rows;
}

export async function importPaypal(actor: Actor, raw: string) {
  const rows = parsePaypalCsv(raw).filter((r) => r.amount < 0 && r.name && !/ausstehend|pending|storniert|cancel/i.test(r.status));
  const [rules, known] = await Promise.all([db.select().from(financeRules), fin.categories()]);
  const minDay = rows.map((r) => r.date).sort()[0];
  const candidates = minDay
    ? await db
        .select()
        .from(financeTransactions)
        .where(and(gte(financeTransactions.bookedOn, minDay), lt(financeTransactions.amount, 0), sql`(${financeTransactions.counterparty} ilike '%paypal%' or ${financeTransactions.purpose} ilike '%paypal%')`, sql`coalesce(${financeTransactions.purpose}, '') not like '%[PayPal:%'`))
    : [];
  const used = new Set<number>();
  let matched = 0;
  let categorized = 0;
  for (const r of rows) {
    const tx = candidates
      .filter((t) => !used.has(t.id) && Math.abs(t.amount - r.amount) < 0.011)
      .map((t) => ({ t, d: daysBetween(r.date, t.bookedOn) }))
      .filter((x) => x.d >= -1 && x.d <= 6)
      .sort((a, b) => Math.abs(a.d) - Math.abs(b.d))[0]?.t;
    if (!tx) continue;
    used.add(tx.id);
    matched++;
    const note = `[PayPal: ${r.name}${r.item ? `, ${r.item}` : ""}]`;
    const patch: Partial<typeof financeTransactions.$inferInsert> = { purpose: `${tx.purpose ?? ""} ${note}`.trim() };
    if (tx.categorySource !== "manual" && (!tx.category || tx.category === fin.UNCLEAR)) {
      const { category, source } = fin.autoCategory({ bookedOn: tx.bookedOn, amount: tx.amount, counterparty: r.name, purpose: r.item ?? "" }, rules, known);
      if (category && category !== fin.UNCLEAR) {
        patch.category = category;
        patch.categorySource = source;
        categorized++;
      }
    }
    await db.update(financeTransactions).set(patch).where(eq(financeTransactions.id, tx.id));
  }
  await audit(actor, "import", "paypal", null, { rows: rows.length, matched, categorized });
  return { rows: rows.length, matched, categorized, unmatched: rows.length - matched };
}

// Aktien (Kurse von Yahoo Finance, ohne Schlüssel; läuft vom Server aus)

const UA = { "user-agent": "Mozilla/5.0 (compatible; LifeDashboard/1.0)" };

type Quote = { symbol: string; name: string | null; currency: string | null; price: number; prevClose: number | null; closes: { day: string; close: number }[] };

export async function fetchQuote(symbol: string): Promise<Quote> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`;
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Kursabruf ${symbol}: HTTP ${res.status}`);
  const json = await res.json();
  const r = json?.chart?.result?.[0];
  if (!r?.meta?.regularMarketPrice) throw new Error(json?.chart?.error?.description ?? `Kein Kurs für ${symbol}`);
  const ts: number[] = r.timestamp ?? [];
  const cl: (number | null)[] = r.indicators?.quote?.[0]?.close ?? [];
  const closes = ts.map((t, i) => ({ day: dayKey(new Date(t * 1000)), close: cl[i] })).filter((x): x is { day: string; close: number } => x.close != null);
  const prev = closes.length >= 2 ? closes.at(-2)!.close : (r.meta.chartPreviousClose ?? null);
  return { symbol: r.meta.symbol ?? symbol, name: r.meta.longName ?? r.meta.shortName ?? null, currency: r.meta.currency ?? null, price: r.meta.regularMarketPrice, prevClose: prev, closes };
}

export async function searchSymbols(q: string) {
  const res = await fetch(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0`, { headers: UA, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Symbolsuche: HTTP ${res.status}`);
  const json = await res.json();
  return ((json.quotes ?? []) as { symbol: string; shortname?: string; longname?: string; exchDisp?: string; quoteType?: string }[]).map((x) => ({
    symbol: x.symbol,
    name: x.longname ?? x.shortname ?? x.symbol,
    exchange: x.exchDisp ?? null,
    type: x.quoteType ?? null,
  }));
}

export type WatchInput = { id?: number | null; symbol: string; name?: string | null; shares?: number | null; buyPrice?: number | null; alertPct?: number; above?: number | null; below?: number | null };

export async function upsertWatch(actor: Actor, input: WatchInput) {
  const values = {
    symbol: input.symbol.trim().toUpperCase(),
    name: input.name?.trim() || null,
    shares: input.shares ?? null,
    buyPrice: input.buyPrice ?? null,
    alertPct: input.alertPct ?? 5,
    above: input.above ?? null,
    below: input.below ?? null,
  };
  const [row] = input.id
    ? await db.update(watchlist).set(values).where(eq(watchlist.id, input.id)).returning()
    : await db.insert(watchlist).values(values).onConflictDoUpdate({ target: watchlist.symbol, set: values }).returning();
  await audit(actor, input.id ? "update" : "create", "watchlist", row.id, values);
  refreshQuotes([row.symbol]).catch(() => {});
  return row;
}

export async function deleteWatch(actor: Actor, id: number) {
  one(await db.delete(watchlist).where(eq(watchlist.id, id)).returning(), "Wertpapier");
  await audit(actor, "delete", "watchlist", id);
}

export async function refreshQuotes(symbols?: string[]) {
  const list = await db.select().from(watchlist);
  let ok = 0;
  for (const w of list.filter((x) => !symbols || symbols.includes(x.symbol))) {
    try {
      const q = await fetchQuote(w.symbol);
      await db.update(watchlist).set({ price: q.price, prevClose: q.prevClose, currency: q.currency, name: w.name ?? q.name, priceAt: new Date(), error: null }).where(eq(watchlist.id, w.id));
      if (q.closes.length) await db.insert(stockPrices).values(q.closes.map((c) => ({ symbol: w.symbol, ...c }))).onConflictDoUpdate({ target: [stockPrices.symbol, stockPrices.day], set: { close: sql`excluded.close` } });
      ok++;
    } catch (e) {
      await db.update(watchlist).set({ error: (e as Error).message.slice(0, 200) }).where(eq(watchlist.id, w.id));
    }
  }
  return ok;
}

export async function listWatch() {
  const [list, hist] = await Promise.all([
    db.select().from(watchlist).orderBy(asc(watchlist.position), asc(watchlist.id)),
    db.select().from(stockPrices).where(gte(stockPrices.day, dayKey(new Date(Date.now() - 95 * DAY)))).orderBy(asc(stockPrices.day)),
  ]);
  return list.map((w) => {
    const closes = hist.filter((h) => h.symbol === w.symbol);
    const weekAgo = closes.filter((c) => c.day <= dayKey(new Date(Date.now() - 7 * DAY))).at(-1)?.close ?? null;
    const pct = (a: number | null, b: number | null) => (a != null && b ? r2(((a - b) / b) * 100) : null);
    return {
      ...w,
      dayPct: pct(w.price, w.prevClose),
      weekPct: pct(w.price, weekAgo),
      value: w.shares && w.price ? r2(w.shares * w.price) : null,
      gain: w.shares && w.price && w.buyPrice ? r2(w.shares * (w.price - w.buyPrice)) : null,
      gainPct: pct(w.price, w.buyPrice),
      spark: closes.slice(-30).map((c) => c.close),
    };
  });
}

export async function closesBetween(symbol: string, from: string, to: string) {
  return db.select().from(stockPrices).where(and(eq(stockPrices.symbol, symbol), gte(stockPrices.day, from), lte(stockPrices.day, to))).orderBy(asc(stockPrices.day));
}
