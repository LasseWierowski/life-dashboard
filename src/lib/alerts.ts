// Alert-Engine: eingebaute Regeln, an- und abschaltbar, mit Parametern. Jede Meldung hat einen
// Dedupe-Schlüssel, damit sie genau einmal kommt. In der Ruhezeit (22 bis 7 Uhr) warten Meldungen.
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { alertLog, alertRules, financeTransactions, mealLogs, workouts } from "@/db/schema";
import { bankSession } from "./bank";
import * as fin from "./finance";
import { cashMonth, listWatch, subscriptions, tripOverview } from "./money";
import { weightHistory } from "./nutrition";
import { type Actor, audit } from "./services";
import { berlinDay, berlinParts, dayKey } from "./time";

export type AlertArea = "money" | "food" | "fit" | "stocks";
export const AREA_LABEL: Record<AlertArea, string> = { money: "Finanzen", food: "Ernährung & Gewicht", fit: "Training", stocks: "Aktien" };
export type Priority = "low" | "normal" | "high";
type Fired = { dedupe: string; title: string; body: string; priority?: Priority };
type Ctx = { now: Date; today: string; month: string; p: Record<string, number> };

type RuleDef = {
  key: string;
  area: AlertArea;
  name: string;
  description: string;
  priority: Priority;
  params?: Record<string, { label: string; value: number }>;
  /** Beim allerersten Lauf alles nur stumm vormerken (z. B. bestehende Abos nicht als „neu“ melden). */
  seedSilently?: boolean;
  check: (c: Ctx) => Promise<Fired[]>;
};

const eur = (n: number) => {
  const v = Math.abs(n) < 0.005 ? 0 : n;
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: v % 1 ? 2 : 0 }).format(v);
};
const daysLeftInMonth = (now: Date) => {
  const p = berlinParts(now);
  return new Date(Date.UTC(p.year, p.month, 0)).getUTCDate() - p.day + 1;
};
const isoWeek = (day: string) => {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return `${d.getUTCFullYear()}-W${1 + Math.round(((+d - +y) / 86400000 - 3 + ((y.getUTCDay() + 6) % 7)) / 7)}`;
};

export const RULES: RuleDef[] = [
  {
    key: "budget",
    area: "money",
    name: "Budget fast aufgebraucht",
    description: "Wenn eine Ausgaben-Kategorie im Monat die Warnschwelle oder 100 % erreicht.",
    priority: "normal",
    params: { warnPct: { label: "Warnschwelle in %", value: 80 } },
    async check({ now, month, p }) {
      const o = await fin.monthOverview(month);
      const out: Fired[] = [];
      for (const b of o.budgets.filter((x) => x.kind === "expense" && x.monthly > 0 && x.mode === "percent" && x.name !== "Bargeld")) {
        const pct = Math.round((b.actual / b.monthly) * 100);
        const left = Math.max(0, b.monthly - b.actual);
        if (pct >= 100) out.push({ dedupe: `${month}:${b.name}:100`, title: `${b.name}: Budget aufgebraucht`, body: `${eur(b.actual)} von ${eur(b.monthly)} ausgegeben (${pct} %). Noch ${daysLeftInMonth(now)} Tage im Monat.`, priority: "high" });
        else if (pct >= p.warnPct)
          out.push({ dedupe: `${month}:${b.name}:warn`, title: `${b.name}: ${pct} % verbraucht`, body: `Noch ${eur(left)} für ${daysLeftInMonth(now)} Tage, also etwa ${eur(Math.floor(left / daysLeftInMonth(now)))} pro Tag.` });
      }
      return out;
    },
  },
  {
    key: "low_balance",
    area: "money",
    name: "Kontostand niedrig",
    description: "Wenn der letzte bekannte Kontostand unter die Grenze fällt (Dispo-Gefahr).",
    priority: "high",
    params: { min: { label: "Grenze in €", value: 450 } },
    async check({ p }) {
      const [last] = await db.select({ on: financeTransactions.bookedOn, balance: financeTransactions.balance }).from(financeTransactions).where(sql`${financeTransactions.balance} is not null`).orderBy(desc(financeTransactions.bookedOn), desc(financeTransactions.id)).limit(1);
      if (!last || last.balance == null || last.balance >= p.min) return [];
      return [{ dedupe: last.on, title: "Kontostand niedrig", body: `Stand ${eur(last.balance)} (Buchung vom ${last.on.split("-").reverse().join(".")}). Größere Ausgaben besser bis zum nächsten Geldeingang schieben.` }];
    },
  },
  {
    key: "salary",
    area: "money",
    name: "Gehalt ist da",
    description: "Sobald das Gehalt eingeht, mit Erinnerung an die Sparraten.",
    priority: "normal",
    async check({ today }) {
      const since = dayKey(new Date(Date.parse(today) - 3 * 86400_000));
      const plan = await fin.getPlan();
      const names = plan.incomes.map((i) => i.name);
      if (!names.length) return [];
      const rows = await db.select().from(financeTransactions).where(and(gte(financeTransactions.bookedOn, since), sql`${financeTransactions.amount} > 0`, sql`${financeTransactions.category} in (${sql.join(names.map((n) => sql`${n}`), sql`, `)})`));
      const saving = plan.budgets.filter((b) => b.kind === "saving" && b.monthly > 0);
      return rows.map((t) => ({
        dedupe: String(t.id),
        title: `${t.category} ist da: ${eur(t.amount)}`,
        body: saving.length ? `Jetzt gleich wegsparen:\n${saving.map((s) => `• ${s.name}: ${eur(s.monthly)}`).join("\n")}` : "Denk an deine Sparrate.",
      }));
    },
  },
  {
    key: "savings_missed",
    area: "money",
    name: "Sparen vergessen",
    description: "Wenn bis zum Stichtag im Monat noch nichts in die Spartöpfe ging.",
    priority: "normal",
    params: { day: { label: "Stichtag (Tag im Monat)", value: 10 } },
    async check({ now, month, p }) {
      if (berlinParts(now).day < p.day) return [];
      const o = await fin.monthOverview(month);
      const missing = o.budgets.filter((b) => b.kind === "saving" && b.monthly > 0 && b.actual < b.monthly * 0.5);
      if (!missing.length) return [];
      return [{ dedupe: month, title: "Sparraten noch offen", body: missing.map((b) => `• ${b.name}: ${eur(b.actual)} von ${eur(b.monthly)}`).join("\n") }];
    },
  },
  {
    key: "big_expense",
    area: "money",
    name: "Ungewöhnliche Ausgabe",
    description: "Einzelne Abbuchung über dem Grenzbetrag oder deutlich über dem Üblichen der Kategorie.",
    priority: "normal",
    params: { min: { label: "Grenzbetrag in €", value: 100 }, factor: { label: "Faktor zum Üblichen", value: 3 } },
    async check({ today, p }) {
      const since = dayKey(new Date(Date.parse(today) - 3 * 86400_000));
      const plan = await fin.getPlan();
      const skip = new Set([fin.TRANSFER, "Miete", ...plan.budgets.filter((b) => b.kind === "saving").map((b) => b.name)]);
      const recent = (await db.select().from(financeTransactions).where(and(gte(financeTransactions.bookedOn, since), lt(financeTransactions.amount, 0)))).filter((t) => !skip.has(t.category ?? ""));
      if (!recent.length) return [];
      const typical = await db
        .select({ category: financeTransactions.category, med: sql<number>`percentile_cont(0.5) within group (order by -${financeTransactions.amount})`.mapWith(Number) })
        .from(financeTransactions)
        .where(and(gte(financeTransactions.bookedOn, dayKey(new Date(Date.parse(today) - 120 * 86400_000))), lt(financeTransactions.amount, 0)))
        .groupBy(financeTransactions.category);
      const med = new Map(typical.map((t) => [t.category ?? "", t.med]));
      return recent
        .filter((t) => -t.amount >= p.min || (-t.amount >= 30 && -t.amount >= (med.get(t.category ?? "") ?? Infinity) * p.factor))
        .map((t) => ({ dedupe: String(t.id), title: `Ausgabe: ${eur(-t.amount)}`, body: `${fin.displayName(t)} am ${t.bookedOn.split("-").reverse().join(".")}${t.category ? ` (${t.category})` : ""}.` }));
    },
  },
  {
    key: "new_subscription",
    area: "money",
    name: "Neues Abo erkannt",
    description: "Wenn eine neue regelmäßige Abbuchung auftaucht.",
    priority: "normal",
    seedSilently: true,
    async check() {
      const subs = (await subscriptions()).filter((s) => s.active && !s.ignored);
      return subs.map((s) => ({ dedupe: s.key, title: `Neues Abo: ${s.name}`, body: `${eur(s.amount)} ${s.interval}, seit ${s.first.split("-").reverse().join(".")}. Noch gewollt? Übersicht unter Finanzen → Abos.` }));
    },
  },
  {
    key: "cash",
    area: "money",
    name: "Viel Bargeld",
    description: "Wenn im Monat mehr als der Grenzbetrag abgehoben wurde.",
    priority: "low",
    params: { max: { label: "Grenze in €", value: 100 } },
    async check({ month, p }) {
      const c = await cashMonth(month);
      if (c.withdrawn <= p.max) return [];
      return [{ dedupe: month, title: `Schon ${eur(c.withdrawn)} Bargeld`, body: `Davon notiert: ${eur(c.spent)}. Notier Barausgaben mit /bar 12 Döner, dann weißt du, wo es hingeht.` }];
    },
  },
  {
    key: "bank_consent",
    area: "money",
    name: "Bankfreigabe läuft ab",
    description: "7 Tage und 1 Tag bevor die Freigabe für den Kontoabruf endet.",
    priority: "high",
    async check({ now }) {
      const s = await bankSession();
      if (!s) return [];
      const days = Math.ceil((new Date(s.validUntil).getTime() - now.getTime()) / 86400_000);
      if (days !== 7 && days !== 1) return [];
      return [{ dedupe: `${s.validUntil}:${days}`, title: "Bankfreigabe läuft ab", body: `Die Freigabe für ${s.aspsp} endet in ${days} Tag${days === 1 ? "" : "en"}. Im Dashboard unter Finanzen → Bank neu verbinden.` }];
    },
  },
  {
    key: "monthly_report",
    area: "money",
    name: "Monatsbericht",
    description: "Am 1. des Monats: Einnahmen, Ausgaben, Sparquote und Ausreißer des Vormonats.",
    priority: "normal",
    async check({ now, month }) {
      if (berlinParts(now).hour < 9) return [];
      const prev = fin.shiftMonth(month, -1);
      const o = await fin.monthOverview(prev);
      if (!o.count) return [];
      const over = o.budgets.filter((b) => b.kind === "expense" && b.actual > b.monthly * 1.05).sort((a, b) => b.actual - b.monthly - (a.actual - a.monthly));
      const rate = o.inflow ? Math.round((o.savedActual / o.inflow) * 100) : 0;
      const lines = [`Rein: ${eur(o.inflow)}, raus: ${eur(o.outflow)}, gespart: ${eur(o.savedActual)} (${rate} %).`];
      if (over.length) lines.push("Über Plan:", ...over.slice(0, 4).map((b) => `• ${b.name}: ${eur(b.actual)} statt ${eur(b.monthly)}`));
      else lines.push("Alle Budgets eingehalten. Stark!");
      if (o.uncategorized) lines.push(`${o.uncategorized} Umsätze ohne Kategorie.`);
      return [{ dedupe: prev, title: `Monatsbericht ${prev.split("-").reverse().join("/")}`, body: lines.join("\n") }];
    },
  },
  {
    key: "trip_gap",
    area: "money",
    name: "Reise nicht gedeckt",
    description: "Wenn der Urlaubstopf bis zum Reisestart voraussichtlich nicht reicht.",
    priority: "normal",
    params: { days: { label: "Vorlauf in Tagen", value: 60 } },
    async check({ p }) {
      const t = await tripOverview();
      return t.upcoming
        .filter((x) => x.daysUntil <= p.days && x.covered === false && (x.gap ?? 0) > 20)
        .map((x) => ({ dedupe: `${x.id}:${Math.ceil((x.gap ?? 0) / 100)}`, title: `${x.name}: es fehlen ${eur(x.gap ?? 0)}`, body: `Reise in ${x.daysUntil} Tagen, noch offen ${eur(x.open)}, im Urlaubstopf voraussichtlich ${eur(x.projected ?? 0)}.` }));
    },
  },
  {
    key: "uncategorized",
    area: "money",
    name: "Umsätze ohne Kategorie",
    description: "Einmal pro Woche, wenn mehr als die Grenze an Umsätzen ohne Kategorie im Monat liegt.",
    priority: "low",
    params: { max: { label: "Anzahl", value: 10 } },
    async check({ today, month, p }) {
      const o = await fin.monthOverview(month);
      if (o.uncategorized <= p.max) return [];
      return [{ dedupe: isoWeek(today), title: `${o.uncategorized} Umsätze ohne Kategorie`, body: "Unter Finanzen → Umsätze kurz zuordnen, dann stimmen die Budgets wieder." }];
    },
  },
  {
    key: "weight_plan",
    area: "food",
    name: "Gewicht hinter dem Plan",
    description: "Wenn das Gewicht deutlich unter der geplanten Kurve liegt.",
    priority: "normal",
    params: { kg: { label: "Abstand in kg", value: 1 } },
    async check({ today, p }) {
      const w = await weightHistory(30);
      if (w.deltaToPlan == null || w.deltaToPlan > -p.kg) return [];
      return [{ dedupe: isoWeek(today), title: `Gewicht ${String(-w.deltaToPlan).replace(".", ",")} kg unter Plan`, body: "Leg täglich etwa 200 kcal drauf, z. B. ein Glas Milch und eine Handvoll Nüsse extra." }];
    },
  },
  {
    key: "no_log",
    area: "food",
    name: "Gestern nichts geloggt",
    description: "Morgens, wenn am Vortag kein Essen eingetragen wurde.",
    priority: "low",
    async check({ now }) {
      if (berlinParts(now).hour < 9) return [];
      const y = berlinDay(now, -1);
      const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(mealLogs).where(and(gte(mealLogs.eatenAt, y.start), lt(mealLogs.eatenAt, y.end)));
      if (n) return [];
      return [{ dedupe: dayKey(y.start), title: "Gestern nichts geloggt", body: "Ohne Einträge sieht der Coach nicht, wie es läuft. Schreib mir einfach, was du isst." }];
    },
  },
  {
    key: "training_gap",
    area: "fit",
    name: "Lange kein Training",
    description: "Wenn seit dem letzten Training mehr Tage als die Grenze vergangen sind.",
    priority: "normal",
    params: { days: { label: "Tage", value: 4 } },
    async check({ today, p }) {
      const [last] = await db.select().from(workouts).orderBy(desc(workouts.day)).limit(1);
      if (!last) return [];
      const gap = Math.round((Date.parse(today) - Date.parse(last.day)) / 86400_000);
      if (gap < p.days) return [];
      return [{ dedupe: last.day, title: `${gap} Tage ohne Training`, body: "Muskeln wachsen nur mit Reiz. Heute eine Einheit? Mit /training siehst du den Plan." }];
    },
  },
  {
    key: "stock_move",
    area: "stocks",
    name: "Starke Kursbewegung",
    description: "Wenn ein Wert der Watchlist an einem Tag stärker als seine Schwelle steigt oder fällt.",
    priority: "normal",
    async check() {
      const list = await listWatch();
      return list
        .filter((w) => w.dayPct != null && w.priceAt && Math.abs(w.dayPct) >= w.alertPct)
        .map((w) => ({ dedupe: `${w.symbol}:${dayKey(w.priceAt!)}`, title: `${w.name ?? w.symbol} ${w.dayPct! > 0 ? "+" : ""}${String(w.dayPct).replace(".", ",")} %`, body: `Kurs ${String(w.price).replace(".", ",")} ${w.currency ?? ""}${w.gainPct != null ? `, seit Kauf ${w.gainPct > 0 ? "+" : ""}${String(w.gainPct).replace(".", ",")} %` : ""}.` }));
    },
  },
  {
    key: "stock_target",
    area: "stocks",
    name: "Kursziel erreicht",
    description: "Wenn ein Wert über das obere oder unter das untere Kursziel geht.",
    priority: "high",
    async check() {
      const list = await listWatch();
      const out: Fired[] = [];
      for (const w of list) {
        if (w.price == null) continue;
        if (w.above != null && w.price >= w.above) out.push({ dedupe: `${w.symbol}:above:${w.above}`, title: `${w.name ?? w.symbol} über ${w.above}`, body: `Aktuell ${w.price} ${w.currency ?? ""}.` });
        if (w.below != null && w.price <= w.below) out.push({ dedupe: `${w.symbol}:below:${w.below}`, title: `${w.name ?? w.symbol} unter ${w.below}`, body: `Aktuell ${w.price} ${w.currency ?? ""}.` });
      }
      return out;
    },
  },
];

export async function getRules() {
  const rows = await db.select().from(alertRules);
  const over = new Map(rows.map((r) => [r.key, r]));
  return RULES.map((r) => {
    const o = over.get(r.key);
    const saved = (o?.params ?? {}) as Record<string, number>;
    const params = Object.fromEntries(Object.entries(r.params ?? {}).map(([k, v]) => [k, { ...v, value: typeof saved[k] === "number" ? saved[k] : v.value }]));
    return { ...r, enabled: o?.enabled ?? true, params };
  });
}

export async function setRule(actor: Actor, key: string, patch: { enabled?: boolean; params?: Record<string, number> }) {
  const def = RULES.find((r) => r.key === key);
  if (!def) throw new Error(`Unbekannte Regel: ${key}`);
  const [cur] = await db.select().from(alertRules).where(eq(alertRules.key, key));
  const values = { enabled: patch.enabled ?? cur?.enabled ?? true, params: { ...((cur?.params as object) ?? {}), ...(patch.params ?? {}) }, updatedAt: new Date() };
  await db.insert(alertRules).values({ key, ...values }).onConflictDoUpdate({ target: alertRules.key, set: values });
  await audit(actor, "set", "alert_rule", null, { key, ...patch });
}

export const isQuiet = (now = new Date()) => {
  const h = berlinParts(now).hour;
  return h >= 22 || h < 7;
};

type Send = (kind: string, body: string) => Promise<unknown>;

/**
 * Prüft alle aktiven Regeln, legt neue Meldungen an und verschickt sie (außer in der Ruhezeit,
 * dann bleiben sie „pending“ und gehen beim nächsten Lauf ab 7 Uhr raus; „high“ geht immer).
 */
export async function runAlerts(send: Send, opts: { only?: string[]; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const ctxBase = { now, today: dayKey(now), month: dayKey(now).slice(0, 7) };
  const rules = (await getRules()).filter((r) => r.enabled && (!opts.only || opts.only.includes(r.key)));
  const result = { checked: 0, created: 0, sent: 0, errors: [] as string[] };
  for (const r of rules) {
    result.checked++;
    let fired: Fired[];
    try {
      fired = await r.check({ ...ctxBase, p: Object.fromEntries(Object.entries(r.params).map(([k, v]) => [k, v.value])) });
    } catch (e) {
      result.errors.push(`${r.key}: ${(e as Error).message}`);
      continue;
    }
    if (!fired.length) continue;
    const silent = r.seedSilently && !(await db.select({ id: alertLog.id }).from(alertLog).where(eq(alertLog.ruleKey, r.key)).limit(1)).length;
    for (const f of fired) {
      const [row] = await db
        .insert(alertLog)
        .values({ ruleKey: r.key, dedupe: f.dedupe, title: f.title, body: f.body, priority: f.priority ?? r.priority, status: silent ? "muted" : "pending" })
        .onConflictDoNothing()
        .returning();
      if (row) result.created++;
    }
  }
  result.sent = await flushAlerts(send, now);
  return result;
}

export async function flushAlerts(send: Send, now = new Date()) {
  const quiet = isQuiet(now);
  const pending = (await db.select().from(alertLog).where(and(eq(alertLog.status, "pending"), gte(alertLog.createdAt, new Date(now.getTime() - 36 * 3600_000)))).orderBy(alertLog.id)).filter(
    (a) => !quiet || a.priority === "high",
  );
  if (!pending.length) return 0;
  // Mehrere Meldungen auf einmal kommen als eine Nachricht
  const fmt = (a: (typeof pending)[number]) => `${a.priority === "high" ? "⚠️ " : ""}${a.title}\n${a.body}`;
  const text = pending.length === 1 ? fmt(pending[0]) : `${pending.length} Hinweise\n\n${pending.map(fmt).join("\n\n")}`;
  const ids = pending.map((a) => a.id);
  try {
    await send("alert", text);
    await db.update(alertLog).set({ status: "sent", sentAt: new Date() }).where(inArray(alertLog.id, ids));
    return ids.length;
  } catch (e) {
    console.error("Alert senden:", e);
    await db.update(alertLog).set({ status: "failed" }).where(inArray(alertLog.id, ids));
    return 0;
  }
}

export const recentAlerts = (limit = 50) => db.select().from(alertLog).where(sql`${alertLog.status} <> 'muted'`).orderBy(desc(alertLog.id)).limit(limit);
