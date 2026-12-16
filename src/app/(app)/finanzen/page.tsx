import { ArrowDownLeft, Banknote, CandlestickChart, Plane, Repeat, ArrowUpRight, Building2, ChevronLeft, ChevronRight, CircleCheck, LayoutDashboard, Landmark, ListOrdered, PiggyBank, Plus, ReceiptText, SlidersHorizontal, Trash2, TriangleAlert, Upload, Wallet } from "lucide-react";
import Link from "next/link";
import {
  connectBankAction,
  deleteBudgetAction,
  deleteIncomeAction,
  deleteRuleAction,
  disconnectBankAction,
  importCsvAction,
  importPaypalAction,
  saveBudgetAction,
  saveIncomeAction,
  syncBankAction,
} from "@/app/(app)/finanzen/actions";
import { AbosTab, CashTab, StocksTab, TripsTab } from "@/app/(app)/finanzen/extras";
import { CategorySelect } from "@/components/finance";
import { CardHead, PageHead } from "@/components/page-head";
import * as bank from "@/lib/bank";
import * as fin from "@/lib/finance";

type Search = { tab?: string; monat?: string; kategorie?: string; q?: string; ok?: string; fehler?: string; bank?: string };

const eur = (v: number, digits = 0) => (Math.abs(v) < 0.005 ? 0 : v).toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits }) + " €";
const pct = (v: number) => v.toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " %";
const monthLabel = (m: string) => new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const monthShort = (m: string) => new Intl.DateTimeFormat("de-DE", { month: "short", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`)).replace(".", "");
const daysUntil = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86400_000);
const dayLabel = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;

const TABS = [
  { id: "uebersicht", label: "Übersicht", Icon: LayoutDashboard },
  { id: "plan", label: "Plan", Icon: SlidersHorizontal },
  { id: "umsaetze", label: "Umsätze", Icon: ListOrdered },
  { id: "reisen", label: "Reisen", Icon: Plane },
  { id: "abos", label: "Abos", Icon: Repeat },
  { id: "bargeld", label: "Bargeld", Icon: Banknote },
  { id: "aktien", label: "Aktien", Icon: CandlestickChart },
  { id: "bank", label: "Bank", Icon: Landmark },
] as const;

export default async function FinancePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const tab = TABS.some((t) => t.id === sp.tab) ? sp.tab! : "uebersicht";
  const month = fin.isMonth(sp.monat) ? sp.monat : fin.currentMonth();
  const plan = await fin.getPlan();
  const link = (patch: Partial<Search>) => {
    const p = new URLSearchParams(Object.entries({ tab, monat: sp.monat, kategorie: sp.kategorie, q: sp.q, ...patch }).filter(([, v]) => v) as [string, string][]);
    if (p.get("tab") === "uebersicht") p.delete("tab");
    return `/finanzen${p.size ? `?${p}` : ""}`;
  };

  return (
    <div className="area-money">
      <PageHead area="money" title="Finanzen" sub={`Plan: ${eur(plan.income)} Einkommen im Monat, davon ${eur(plan.saving)} sparen`} />
      <nav className="tabs">
        {TABS.map(({ id, label, Icon }) => (
          <Link key={id} href={link({ tab: id, kategorie: undefined, q: undefined })} className="tab" aria-current={tab === id ? "page" : undefined}>
            <Icon aria-hidden /> {label}
          </Link>
        ))}
      </nav>
      {sp.ok && (
        <p className="card notice">
          <CircleCheck aria-hidden /> {sp.ok}
        </p>
      )}
      {sp.fehler && (
        <p className="card notice area-goals">
          <TriangleAlert aria-hidden /> {sp.fehler}
        </p>
      )}
      {tab === "uebersicht" && <Overview month={month} link={link} />}
      {tab === "plan" && <PlanTab plan={plan} />}
      {tab === "umsaetze" && <Transactions month={sp.monat && fin.isMonth(sp.monat) ? sp.monat : null} category={sp.kategorie} q={sp.q} link={link} />}
      {tab === "bank" && <BankTab />}
      {tab === "reisen" && <TripsTab />}
      {tab === "abos" && <AbosTab />}
      {tab === "bargeld" && (
        <>
          <MonthNav month={month} link={link} />
          <CashTab month={month} />
        </>
      )}
      {tab === "aktien" && <StocksTab />}
    </div>
  );
}

function MonthNav({ month, link }: { month: string; link: (p: Partial<Search>) => string }) {
  return (
    <div className="fin-month-nav">
      <Link className="icon-button" href={link({ monat: fin.shiftMonth(month, -1) })} aria-label="Vormonat">
        <ChevronLeft aria-hidden />
      </Link>
      <strong>{monthLabel(month)}</strong>
      <Link className="icon-button" href={link({ monat: fin.shiftMonth(month, 1) })} aria-label="Nächster Monat">
        <ChevronRight aria-hidden />
      </Link>
      {month !== fin.currentMonth() && (
        <Link className="chip" href={link({ monat: undefined })}>
          Aktueller Monat
        </Link>
      )}
    </div>
  );
}

async function Overview({ month, link }: { month: string; link: (p: Partial<Search>) => string }) {
  const [o, pots, hist] = await Promise.all([fin.monthOverview(month), fin.pots(), fin.history(12, month)]);
  const expensePlan = o.plan.expenses;
  const expenseActual = o.budgets.filter((b) => b.kind === "expense").reduce((s, b) => s + b.actual, 0);
  const incomeActual = o.incomes.reduce((s, i) => s + i.actual, 0);

  if (!o.count && !(await fin.lastImport())?.count) {
    return (
      <div className="card stack">
        <CardHead area="money" Icon={Upload} title="Noch keine Umsätze" />
        <p className="muted">
          Lade unter <Link href={link({ tab: "umsaetze" })}>Umsätze</Link> einen CSV-Export deiner Bank hoch oder verbinde unter <Link href={link({ tab: "bank" })}>Bank</Link> dein Konto. Der Plan steht schon.
        </p>
      </div>
    );
  }

  return (
    <>
      <MonthNav month={month} link={link} />
      <dl className="fin-kpis">
        <div className="card fin-kpi">
          <dt>Einnahmen</dt>
          <dd>
            {eur(o.inflow)}
            <small>davon geplant {eur(incomeActual)} von {eur(o.plan.income)}</small>
          </dd>
        </div>
        <div className="card fin-kpi">
          <dt>Ausgaben laut Budget</dt>
          <dd className={expenseActual > expensePlan ? "fin-bad" : undefined}>
            {eur(expenseActual)}
            <small>Budget {eur(expensePlan)} · gesamt raus {eur(o.outflow)}</small>
          </dd>
        </div>
        <div className="card fin-kpi">
          <dt>Gespart</dt>
          <dd className={o.savedActual >= o.plan.saving ? "fin-good" : undefined}>
            {eur(o.savedActual)}
            <small>Ziel {eur(o.plan.saving)}</small>
          </dd>
        </div>
        <div className="card fin-kpi">
          <dt>Kontostand</dt>
          <dd className={o.balance?.amount != null && o.balance.amount < 0 ? "fin-bad" : undefined}>
            {o.balance?.amount != null ? eur(o.balance.amount) : "–"}
            <small>{o.balance ? `aktuell, Stand ${dayLabel(o.balance.on)}${o.balance.on.slice(0, 4)}` : "noch keine Daten"}</small>
          </dd>
        </div>
      </dl>

      {o.uncategorized > 0 && (
        <p className="card notice">
          <ReceiptText aria-hidden />
          <span>{o.uncategorized} Umsätze in diesem Monat haben noch keine Kategorie.</span>
          <Link className="button-outline" href={link({ tab: "umsaetze", kategorie: "-" })}>
            Zuordnen
          </Link>
        </p>
      )}

      <div className="grid cols-main-side">
        <div className="stack-lg">
          <section className="card">
            <CardHead area="money" Icon={Wallet} title="Budget" />
            <div className="fin-lines">
              {o.budgets
                .filter((b) => b.kind === "expense")
                .map((b) => {
                  const share = b.monthly ? b.actual / b.monthly : b.actual > 0 ? 1.5 : 0;
                  return (
                    <Link key={b.id} href={link({ tab: "umsaetze", kategorie: b.name })}>
                      <div className="fin-line-head">
                        <span>{b.name}</span>
                        <span>
                          <b className={share > 1 ? "fin-bad" : undefined}>{eur(b.actual)}</b> von {eur(b.monthly)}
                        </span>
                      </div>
                      <div className="bar">
                        <div className={`bar-fill ${share > 1 ? "bar-over" : "bar-money"}`} style={{ width: `${Math.min(100, share * 100)}%` }} />
                      </div>
                    </Link>
                  );
                })}
            </div>
          </section>

          <section className="card">
            <CardHead area="money" Icon={ArrowUpRight} title="Verlauf (12 Monate)" />
            <HistoryChart data={hist} />
          </section>

          {o.other.length > 0 && (
            <section className="card">
              <CardHead area="money" Icon={ArrowDownLeft} title="Außerhalb des Plans" />
              <table className="fin-table">
                <tbody>
                  {o.other.map((r) => (
                    <tr key={r.category}>
                      <td>
                        <Link href={link({ tab: "umsaetze", kategorie: r.category === "Ohne Kategorie" ? "-" : r.category })}>{r.category}</Link>
                      </td>
                      <td className="fin-num muted">{r.count}×</td>
                      <td className={`fin-num ${r.sum < 0 ? "" : "fin-good"}`}>{eur(r.sum, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>

        <aside className="stack-lg">
          <section className="card">
            <CardHead area="money" Icon={PiggyBank} title="Spartöpfe" />
            <div className="fin-lines">
              {pots.map((p) => {
                const done = o.budgets.find((b) => b.id === p.id)?.actual ?? 0;
                return (
                  <div key={p.id}>
                    <div className="fin-line-head">
                      <span>{p.name}</span>
                      <span>
                        <b>{eur(p.balance)}</b>
                        {p.target ? ` von ${eur(p.target)}` : ""}
                      </span>
                    </div>
                    {p.target ? (
                      <div className="bar">
                        <div className="bar-fill bar-saving" style={{ width: `${Math.min(100, (p.balance / p.target) * 100)}%` }} />
                      </div>
                    ) : null}
                    <p className="small muted" style={{ marginTop: 4 }}>
                      {eur(done)} von {eur(p.monthly)} diesen Monat
                      {p.monthsLeft ? ` · Ziel in ca. ${p.monthsLeft} Monaten` : p.target && p.balance >= p.target ? " · Ziel erreicht" : ""}
                    </p>
                  </div>
                );
              })}
            </div>
            <p className="small muted" style={{ marginTop: 12 }}>
              Überweisungen aufs Sparkonto in den Umsätzen einmal dem Topf zuordnen, danach erkennt das Dashboard sie selbst.
            </p>
          </section>
          <section className="card">
            <CardHead area="money" Icon={ArrowDownLeft} title="Einkommen" />
            <table className="fin-table">
              <tbody>
                {o.incomes.map((i) => (
                  <tr key={i.id}>
                    <td>{i.name}</td>
                    <td className="fin-num">
                      <b className={i.actual >= i.amount ? "fin-good" : undefined}>{eur(i.actual)}</b>
                      <span className="muted"> / {eur(i.amount)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </aside>
      </div>
    </>
  );
}

function HistoryChart({ data }: { data: { month: string; inflow: number; outflow: number }[] }) {
  const W = 640,
    H = 200,
    L = 40,
    B = 20,
    T = 8;
  const max = Math.max(500, ...data.flatMap((d) => [d.inflow, d.outflow]));
  const step = max > 2500 ? 1000 : 500;
  const top = Math.ceil(max / step) * step;
  const y = (v: number) => T + (H - B - T) * (1 - v / top);
  const g = (W - L) / data.length;
  const bw = Math.min(16, (g - 8) / 2);
  return (
    <>
      <div className="fin-legend">
        <span>
          <i style={{ background: "var(--text-2)" }} />
          Einnahmen
        </span>
        <span>
          <i style={{ background: "var(--accent)" }} />
          Ausgaben
        </span>
      </div>
      <svg className="fin-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Einnahmen und Ausgaben pro Monat">
        {Array.from({ length: top / step + 1 }, (_, i) => i * step).map((v) => (
          <g key={v}>
            <line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={L - 6} y={y(v) + 3} textAnchor="end">
              {v.toLocaleString("de-DE")}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = L + g * i + g / 2;
          return (
            <g key={d.month}>
              <title>{`${monthLabel(d.month)}: Einnahmen ${eur(d.inflow)}, Ausgaben ${eur(d.outflow)}`}</title>
              <rect x={cx - bw - 1} y={y(d.inflow)} width={bw} height={y(0) - y(d.inflow)} rx={2} fill="var(--text-2)" />
              <rect x={cx + 1} y={y(d.outflow)} width={bw} height={y(0) - y(d.outflow)} rx={2} fill="var(--accent)" />
              <text x={cx} y={H - 5} textAnchor="middle">
                {monthShort(d.month)}
              </text>
            </g>
          );
        })}
      </svg>
    </>
  );
}

const SPLIT_COLORS = [60, 48, 38, 30, 54, 43, 34, 26].map((p) => `color-mix(in srgb, var(--text) ${p}%, var(--card))`);
const SAVE_COLORS = [100, 72, 52, 36].map((p) => `color-mix(in srgb, var(--plan) ${p}%, var(--card))`);

function PlanTab({ plan }: { plan: fin.Plan }) {
  const expenses = plan.budgets.filter((b) => b.kind === "expense");
  const savings = plan.budgets.filter((b) => b.kind === "saving");
  const segs = [
    ...expenses.map((b, i) => ({ name: b.name, v: b.monthly, c: SPLIT_COLORS[i % SPLIT_COLORS.length] })),
    ...savings.map((b, i) => ({ name: b.name, v: b.monthly, c: SAVE_COLORS[i % SAVE_COLORS.length] })),
    ...(plan.rest > 0 ? [{ name: "Puffer", v: plan.rest, c: "var(--line)" }] : []),
  ];
  return (
    <div className="stack-lg">
      <section className="card">
        <CardHead area="money" Icon={Wallet} title="So verteilt sich ein Monat" />
        <div className="fin-split" aria-hidden>
          {segs.map((s) => (
            <span key={s.name} title={`${s.name}: ${eur(s.v)}`} style={{ flex: Math.max(s.v, 0.01), background: s.c }} />
          ))}
        </div>
        <div className="fin-legend" style={{ flexWrap: "wrap" }}>
          {segs.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.c }} />
              {s.name} {eur(s.v)}
            </span>
          ))}
        </div>
        <p className="small muted">
          Einkommen {eur(plan.income)} · Ausgaben {eur(plan.expenses)} · Sparen {eur(plan.saving)} ·{" "}
          <span className={plan.rest < 0 ? "fin-bad" : undefined}>{plan.rest < 0 ? `${eur(-plan.rest)} überplant` : `${eur(plan.rest)} frei`}</span>. Prozent-Budgets wachsen automatisch mit, wenn du
          dein Einkommen änderst.
        </p>
      </section>

      <section className="card">
        <CardHead area="money" Icon={ArrowDownLeft} title="Einkommen pro Monat (netto)" />
        {plan.incomes.map((i) => (
          <form key={i.id} action={saveIncomeAction} className="fin-row-form">
            <input type="hidden" name="id" value={i.id} />
            <input className="input" name="name" defaultValue={i.name} aria-label="Name" required />
            <input className="input fin-num" name="amount" defaultValue={String(i.amount).replace(".", ",")} inputMode="decimal" aria-label="Betrag in Euro" required />
            <select className="input" name="active" defaultValue={i.active ? "1" : "0"} aria-label="Aktiv">
              <option value="1">aktiv</option>
              <option value="0">pausiert</option>
            </select>
            <input className="input" name="note" defaultValue={i.note ?? ""} placeholder="Notiz" aria-label="Notiz" />
            <span className="row-actions">
              <button className="button button-small" type="submit">
                Speichern
              </button>
              <button className="icon-button" formAction={deleteIncomeAction} aria-label={`${i.name} löschen`} title="Löschen">
                <Trash2 aria-hidden />
              </button>
            </span>
          </form>
        ))}
        <form action={saveIncomeAction} className="fin-row-form">
          <input className="input" name="name" placeholder="Neue Einnahme, z. B. Kindergeld" required />
          <input className="input fin-num" name="amount" placeholder="Betrag" inputMode="decimal" required />
          <input type="hidden" name="active" value="1" />
          <span />
          <input className="input" name="note" placeholder="Notiz" />
          <button className="button button-small" type="submit">
            <Plus aria-hidden /> Hinzufügen
          </button>
        </form>
        <p className="small muted" style={{ marginTop: 10 }}>
          Der Name ist zugleich die Kategorie: Eingänge mit „Lohn“ oder „Gehalt“ landen automatisch bei „Gehalt“. Den Nebenjob ordnest du beim ersten Eingang einmal zu.
        </p>
      </section>

      <section className="card">
        <CardHead area="money" Icon={SlidersHorizontal} title="Budgets und Spartöpfe" />
        {plan.budgets.map((b) => (
          <form key={b.id} action={saveBudgetAction} className="fin-row-form fin-budget-form">
            <input type="hidden" name="id" value={b.id} />
            <input className="input" name="name" defaultValue={b.name} aria-label="Name" required />
            <select className="input" name="kind" defaultValue={b.kind} aria-label="Art">
              <option value="expense">Ausgabe</option>
              <option value="saving">Sparen</option>
            </select>
            <select className="input" name="mode" defaultValue={b.mode} aria-label="Einheit">
              <option value="percent">%</option>
              <option value="fixed">€</option>
            </select>
            <input className="input fin-num" name="value" defaultValue={String(b.value).replace(".", ",")} inputMode="decimal" aria-label="Wert" required />
            <span className="fin-calc">{b.mode === "percent" ? `= ${eur(b.monthly)}` : `= ${pct(b.percent)}`}</span>
            <span className="row-actions">
              <button className="button button-small" type="submit">
                Speichern
              </button>
              <button className="icon-button" formAction={deleteBudgetAction} aria-label={`${b.name} löschen`} title="Löschen">
                <Trash2 aria-hidden />
              </button>
            </span>
            {b.kind === "saving" && (
              <div className="field-row fin-wide" style={{ gridColumn: "1 / -1", margin: 0 }}>
                <div className="field">
                  <label>Sparziel (€, optional)</label>
                  <input className="input" name="target" defaultValue={b.target != null ? String(b.target).replace(".", ",") : ""} inputMode="decimal" />
                </div>
                <div className="field">
                  <label>Schon vorhanden (€)</label>
                  <input className="input" name="startBalance" defaultValue={String(b.startBalance).replace(".", ",")} inputMode="decimal" />
                </div>
              </div>
            )}
          </form>
        ))}
        <form action={saveBudgetAction} className="fin-row-form fin-budget-form">
          <input className="input" name="name" placeholder="Neues Budget" required />
          <select className="input" name="kind" defaultValue="expense" aria-label="Art">
            <option value="expense">Ausgabe</option>
            <option value="saving">Sparen</option>
          </select>
          <select className="input" name="mode" defaultValue="percent" aria-label="Einheit">
            <option value="percent">%</option>
            <option value="fixed">€</option>
          </select>
          <input className="input fin-num" name="value" placeholder="Wert" inputMode="decimal" required />
          <span />
          <button className="button button-small" type="submit">
            <Plus aria-hidden /> Hinzufügen
          </button>
        </form>
      </section>
    </div>
  );
}

async function Transactions({ month, category, q, link }: { month: string | null; category?: string; q?: string; link: (p: Partial<Search>) => string }) {
  const m = month ?? (category || q ? undefined : fin.currentMonth());
  const [rows, groups, rules, last] = await Promise.all([
    fin.listTransactions({ month: m, category: category === "-" ? null : category, q, limit: 400 }),
    fin.categories(),
    fin.listRules(),
    fin.lastImport(),
  ]);
  const all = [...groups.expense, ...groups.saving, ...groups.income, ...groups.special];
  const sum = rows.reduce((s, r) => s + r.amount, 0);
  return (
    <div className="grid cols-main-side">
      <div className="stack-lg">
        {m && <MonthNav month={m} link={link} />}
        <form className="fin-filters" action="/finanzen">
          <input type="hidden" name="tab" value="umsaetze" />
          {m && <input type="hidden" name="monat" value={m} />}
          <input className="input" name="q" defaultValue={q} placeholder="Suchen (Name oder Zweck)" />
          <select className="input" name="kategorie" defaultValue={category ?? ""}>
            <option value="">Alle Kategorien</option>
            <option value="-">Ohne Kategorie</option>
            {all.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <button className="button button-small" type="submit">
            Filtern
          </button>
          {(category || q) && (
            <Link className="chip" href={link({ kategorie: undefined, q: undefined })}>
              zurücksetzen
            </Link>
          )}
        </form>
        <section className="card">
          <div className="section-head">
            <span className="section-title">
              {rows.length} Umsätze{rows.length === 400 ? " (gekürzt)" : ""}
            </span>
            <span className={`small ${sum >= 0 ? "fin-good" : ""}`}>Summe {eur(sum, 2)}</span>
          </div>
          {rows.length ? (
            rows.map((t) => (
              <div key={t.id} className="fin-tx">
                <span className="fin-tx-date">{dayLabel(t.bookedOn)}</span>
                <span className="fin-tx-main">
                  <span className="fin-tx-name" title={t.counterparty ?? undefined}>
                    {fin.displayName(t)}
                  </span>
                  <span className="fin-tx-purpose" title={t.purpose ?? undefined}>
                    {t.purpose}
                  </span>
                </span>
                <span className={`fin-tx-amount ${t.amount > 0 ? "fin-good" : ""}`}>{eur(t.amount, 2)}</span>
                <span className="fin-tx-cat">
                  <CategorySelect id={t.id} value={t.category} groups={groups} positive={t.amount > 0} />
                </span>
              </div>
            ))
          ) : (
            <p className="muted">Keine Umsätze gefunden.</p>
          )}
        </section>
      </div>
      <aside className="stack-lg side-first">
        <form action={importCsvAction} className="card stack">
          <CardHead area="money" Icon={Upload} title="CSV importieren" />
          <p className="small muted">
            Umsatzexport aus dem Online-Banking der Volksbank (CSV). Doppelte Buchungen werden erkannt, du kannst also einfach immer den ganzen Zeitraum hochladen.
            {last?.max ? ` Letzter Umsatz: ${dayLabel(last.max)}${last.max.slice(0, 4)}.` : ""}
          </p>
          <input className="input" type="file" name="file" accept=".csv,.txt,.data,text/csv" required />
          <button className="button button-area" type="submit">
            Importieren
          </button>
        </form>
        <form action={importPaypalAction} className="card stack">
          <CardHead area="money" Icon={Upload} title="PayPal-Export zuordnen" />
          <p className="small muted">
            Bei PayPal unter Aktivitäten → Abrechnungen einen CSV-Bericht herunterladen und hier hochladen. Ich ordne damit die „PayPal (unklar)“-Abbuchungen dem echten Händler zu und kategorisiere sie neu.
          </p>
          <input className="input" type="file" name="file" accept=".csv,text/csv" required />
          <button className="button-outline" type="submit">
            PayPal-CSV zuordnen
          </button>
        </form>
        {rules.length > 0 && (
          <details className="card">
            <summary className="section-title">Gelernte Zuordnungen ({rules.length})</summary>
            <table className="fin-table">
              <tbody>
                {rules.map((r) => (
                  <tr key={r.id}>
                    <td>{r.pattern}</td>
                    <td className="muted">{r.category}</td>
                    <td className="fin-num">
                      <form action={deleteRuleAction}>
                        <input type="hidden" name="id" value={r.id} />
                        <button className="icon-button" aria-label="Regel löschen" title="Löschen">
                          <Trash2 aria-hidden />
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </aside>
    </div>
  );
}

async function BankTab() {
  const [configured, session] = await Promise.all([bank.bankConfigured(), bank.bankSession()]);
  if (!configured) {
    return (
      <section className="card stack">
        <CardHead area="money" Icon={Building2} title="Bank verbinden (einmalige Einrichtung)" />
        <p>
          Die Anbindung läuft über <strong>Enable Banking</strong>, einen zugelassenen Kontoinformationsdienst nach PSD2. Für eigene Konten ist das kostenlos. Das Dashboard bekommt nur
          Lesezugriff auf Umsätze und Kontostand, Überweisungen sind nicht möglich.
        </p>
        <ol className="stack" style={{ paddingLeft: 20 }}>
          <li>
            Auf <a href="https://enablebanking.com/sign-in/">enablebanking.com</a> registrieren und im Control Panel unter <em>API applications</em> eine Anwendung anlegen: Umgebung{" "}
            <em>Production</em>, Redirect-URL <code>{`${process.env.PUBLIC_URL ?? ""}/finanzen/bank/callback`}</code>. Den Schlüssel im Browser erzeugen lassen, die PEM-Datei wird
            heruntergeladen.
          </li>
          <li>
            Bei der Anwendung <em>Link accounts</em> wählen und dein Volksbank-Konto einmal mit SecureGo plus freigeben (das schaltet den kostenlosen „restricted mode“ frei).
          </li>
          <li>
            Die PEM-Datei als <code>~/dev/life-dashboard/.credentials/enablebanking.pem</code> speichern, die Application-ID in <code>.credentials/enablebanking-app-id.txt</code>, dann{" "}
            <code>ops/bank-setup.sh</code> ausführen (oder Claude Bescheid geben).
          </li>
          <li>Danach hier auf „Verbinden“ tippen. Die Freigabe gilt bis zu 180 Tage, das Dashboard erinnert dich per Telegram vor Ablauf.</li>
        </ol>
        <p className="small muted">Bis dahin funktioniert alles mit dem CSV-Import unter Umsätze.</p>
      </section>
    );
  }
  if (!session) {
    return <BankSearch />;
  }
  const days = daysUntil(session.validUntil);
  const expired = days <= 0;
  return (
    <section className="card stack">
      <CardHead area="money" Icon={Landmark} title={session.aspsp} />
      <table className="fin-table">
        <tbody>
          {session.accounts.map((a) => (
            <tr key={a.uid}>
              <td>{a.name ?? "Konto"}</td>
              <td className="muted">{a.iban ?? ""}</td>
            </tr>
          ))}
          <tr>
            <td>Freigabe</td>
            <td className={expired || days < 7 ? "fin-bad" : "muted"}>
              {expired ? "abgelaufen" : `noch ${days} Tage (bis ${new Date(session.validUntil).toLocaleDateString("de-DE")})`}
            </td>
          </tr>
          <tr>
            <td>Letzter Abruf</td>
            <td className="muted">{session.lastSync ? new Date(session.lastSync).toLocaleString("de-DE", { timeZone: "Europe/Berlin" }) : "noch nie"}</td>
          </tr>
          {session.lastError && (
            <tr>
              <td>Fehler</td>
              <td className="fin-bad">{session.lastError}</td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="small muted">Neue Umsätze kommen jeden Morgen gegen 7:45 Uhr automatisch.</p>
      <div className="quick">
        {expired ? (
          <form action={connectBankAction}>
            <input type="hidden" name="aspsp" value={session.aspsp} />
            <button className="button button-area button-small">Neu verbinden</button>
          </form>
        ) : (
          <form action={syncBankAction}>
            <button className="button button-area button-small">Jetzt abrufen</button>
          </form>
        )}
        <form action={disconnectBankAction}>
          <button className="button-outline">Trennen</button>
        </form>
      </div>
    </section>
  );
}

async function BankSearch() {
  let banks: Awaited<ReturnType<typeof bank.listBanks>> = [];
  let error: string | null = null;
  try {
    banks = await bank.listBanks("volksbank");
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <section className="card stack">
      <CardHead area="money" Icon={Building2} title="Bank verbinden" />
      {error ? (
        <p className="fin-bad">{error}</p>
      ) : (
        <>
          <p className="small muted">Wähle deine Bank. Du wirst zur Freigabe weitergeleitet (SecureGo plus) und kommst danach hierher zurück.</p>
          <ul className="list">
            {banks.map((b) => (
              <li key={b.name} className="row row-compact">
                <span className="row-main">
                  <span className="row-title">{b.name}</span>
                </span>
                <form action={connectBankAction}>
                  <input type="hidden" name="aspsp" value={b.name} />
                  <button className="button button-small">Verbinden</button>
                </form>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
