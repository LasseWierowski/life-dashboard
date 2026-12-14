// Weitere Finanz-Reiter: Reisen, Abos, Aktien, Bargeld.
import { Banknote, CandlestickChart, Plane, Plus, RefreshCw, Repeat, Trash2 } from "lucide-react";
import {
  deleteCashAction,
  deleteTripAction,
  deleteWatchAction,
  ignoreAboAction,
  logCashAction,
  refreshQuotesAction,
  saveTripAction,
  saveWatchAction,
} from "@/app/(app)/finanzen/actions";
import { EmptyState } from "@/components/illustrations";
import { CardHead } from "@/components/page-head";
import * as fin from "@/lib/finance";
import * as money from "@/lib/money";
import { dayKey } from "@/lib/time";

const eur = (v: number, digits = 0) => (Math.abs(v) < 0.005 ? 0 : v).toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits }) + " €";
const de = (d: string) => d.split("-").reverse().join(".");
const n = (v: number | null | undefined, digits = 2) => (v == null ? "" : v.toLocaleString("de-DE", { maximumFractionDigits: digits }));
const signed = (v: number | null) => (v == null ? "–" : `${v > 0 ? "+" : ""}${n(v, 1)} %`);

// Reisen

export async function TripsTab() {
  const t = await money.tripOverview(dayKey(new Date()));
  return (
    <div className="grid cols-main-side">
      <div className="stack-lg">
        <section className="card">
          <CardHead area="money" Icon={Plane} title="Kommende Reisen">
            {t.pot && (
              <span className="muted small">
                Urlaubstopf: {eur(t.pot.balance)} + {eur(t.pot.monthly)}/Monat
              </span>
            )}
          </CardHead>
          {t.upcoming.length ? (
            <div className="fin-lines">
              {t.upcoming.map((x) => {
                const paid = x.budget ? Math.min(100, (x.spent / x.budget) * 100) : 0;
                return (
                  <div key={x.id}>
                    <div className="fin-line-head">
                      <span>
                        <b>{x.name}</b> · {de(x.startDate)}
                        {x.endDate ? ` bis ${de(x.endDate)}` : ""} · in {x.daysUntil} Tagen
                      </span>
                      <span>
                        {eur(x.spent)} von {eur(x.budget)} bezahlt
                      </span>
                    </div>
                    <div className="bar">
                      <div className="bar-fill bar-money" style={{ width: `${paid}%` }} />
                    </div>
                    <p className={`small ${x.covered === false ? "fin-bad" : "muted"}`} style={{ marginTop: 6 }}>
                      {x.covered == null
                        ? `Noch offen: ${eur(x.open)}. Lege einen Spartopf „Urlaub“ an, dann rechne ich mit.`
                        : x.covered
                          ? `Noch offen ${eur(x.open)}, bis zum Start voraussichtlich ${eur(x.projected ?? 0)} im Topf. Passt.`
                          : `Noch offen ${eur(x.open)}, im Topf voraussichtlich nur ${eur(x.projected ?? 0)}. Es fehlen ${eur(x.gap ?? 0)}.`}
                    </p>
                    <details>
                      <summary className="small muted">Bearbeiten</summary>
                      <TripForm trip={x} />
                    </details>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState kind="money" title="Noch keine Reise geplant">
              <p className="empty-sub">Trag deine Urlaube ein, dann siehst du, ob der Urlaubstopf rechtzeitig reicht.</p>
            </EmptyState>
          )}
        </section>
        {t.past.length > 0 && (
          <details className="card">
            <summary className="section-title">Vergangene Reisen ({t.past.length})</summary>
            <ul className="list">
              {t.past.map((x) => (
                <li key={x.id} className="row row-compact">
                  <span className="row-main">
                    <span className="row-title">{x.name}</span>
                    <span className="row-meta">
                      {de(x.startDate)} · {eur(x.spent)} von {eur(x.budget)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <aside className="stack-lg">
        <section className="card">
          <CardHead area="money" Icon={Plus} title="Reise hinzufügen" />
          <TripForm />
        </section>
      </aside>
    </div>
  );
}

function TripForm({ trip }: { trip?: { id: number; name: string; startDate: string; endDate: string | null; budget: number; spent: number; note: string | null } }) {
  return (
    <form action={saveTripAction} className="stack" style={{ marginTop: trip ? 10 : 0 }}>
      {trip && <input type="hidden" name="id" value={trip.id} />}
      <input className="input" name="name" placeholder="z. B. Mallorca" defaultValue={trip?.name} required />
      <div className="field-row">
        <div className="field">
          <label>Start</label>
          <input className="input" type="date" name="startDate" defaultValue={trip?.startDate} required />
        </div>
        <div className="field">
          <label>Ende</label>
          <input className="input" type="date" name="endDate" defaultValue={trip?.endDate ?? ""} />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label>Budget gesamt (€)</label>
          <input className="input" name="budget" inputMode="decimal" defaultValue={trip?.budget ?? ""} />
        </div>
        <div className="field">
          <label>Schon bezahlt (€)</label>
          <input className="input" name="spent" inputMode="decimal" defaultValue={trip?.spent ?? ""} />
        </div>
      </div>
      <input className="input" name="note" placeholder="Notiz (optional)" defaultValue={trip?.note ?? ""} />
      <div style={{ display: "flex", gap: 8 }}>
        <button className="button button-area button-small" type="submit">
          Speichern
        </button>
        {trip && (
          <button className="button-outline danger" formAction={deleteTripAction} type="submit">
            <Trash2 aria-hidden /> Löschen
          </button>
        )}
      </div>
    </form>
  );
}

// Abos

export async function AbosTab() {
  const subs = await money.subscriptions(dayKey(new Date()));
  const active = subs.filter((s) => s.active && !s.ignored);
  const total = active.reduce((s, x) => s + x.monthly, 0);
  const rest = subs.filter((s) => !s.active || s.ignored);
  return (
    <div className="stack-lg">
      <dl className="fin-kpis">
        <div className="card fin-kpi">
          <dt>Abos pro Monat</dt>
          <dd>
            {eur(total, 2)}
            <small>{active.length} aktiv erkannt</small>
          </dd>
        </div>
        <div className="card fin-kpi">
          <dt>Pro Jahr</dt>
          <dd>{eur(total * 12)}</dd>
        </div>
      </dl>
      <section className="card">
        <CardHead area="money" Icon={Repeat} title="Laufende Abos" />
        {active.length ? (
          <table className="fin-table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="fin-num">Betrag</th>
                <th>Rhythmus</th>
                <th>Nächste</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {active.map((s) => (
                <tr key={s.key}>
                  <td>
                    {s.name}
                    <div className="small muted">
                      seit {de(s.first)} · {s.count}× · {s.category ?? "ohne Kategorie"}
                    </div>
                  </td>
                  <td className="fin-num">{eur(s.amount, 2)}</td>
                  <td>{s.interval}</td>
                  <td>{de(s.next)}</td>
                  <td>
                    <form action={ignoreAboAction}>
                      <input type="hidden" name="key" value={s.key} />
                      <input type="hidden" name="ignored" value="1" />
                      <button className="button-outline" type="submit" title="Ist kein Abo">
                        Kein Abo
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState kind="money" title="Keine Abos erkannt">
            <p className="empty-sub">Sobald Umsätze da sind, erkenne ich regelmäßige Abbuchungen automatisch.</p>
          </EmptyState>
        )}
      </section>
      {rest.length > 0 && (
        <details className="card">
          <summary className="section-title">Beendet oder ausgeblendet ({rest.length})</summary>
          <table className="fin-table">
            <tbody>
              {rest.map((s) => (
                <tr key={s.key}>
                  <td>
                    {s.name}
                    <div className="small muted">
                      zuletzt {de(s.last)} · {s.ignored ? "ausgeblendet" : "beendet"}
                    </div>
                  </td>
                  <td className="fin-num">{eur(s.amount, 2)}</td>
                  <td>
                    {s.ignored && (
                      <form action={ignoreAboAction}>
                        <input type="hidden" name="key" value={s.key} />
                        <input type="hidden" name="ignored" value="0" />
                        <button className="button-outline" type="submit">
                          Wieder zeigen
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}

// Aktien

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const w = 120;
  const h = 32;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / (max - min || 1)) * (h - 4)}`).join(" ");
  const up = values.at(-1)! >= values[0];
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden>
      <polyline points={pts} fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className={up ? "spark-up" : "spark-down"} />
    </svg>
  );
}

export async function StocksTab() {
  const list = await money.listWatch();
  const value = list.reduce((s, w) => s + (w.value ?? 0), 0);
  const gain = list.reduce((s, w) => s + (w.gain ?? 0), 0);
  return (
    <div className="grid cols-main-side">
      <div className="stack-lg">
        {value > 0 && (
          <dl className="fin-kpis">
            <div className="card fin-kpi">
              <dt>Depotwert (Watchlist)</dt>
              <dd>{eur(value)}</dd>
            </div>
            <div className="card fin-kpi">
              <dt>Gewinn/Verlust</dt>
              <dd className={gain >= 0 ? "fin-good" : "fin-bad"}>{eur(gain)}</dd>
            </div>
          </dl>
        )}
        <section className="card">
          <CardHead area="money" Icon={CandlestickChart} title="Watchlist">
            <form action={refreshQuotesAction}>
              <button className="button-outline" type="submit">
                <RefreshCw aria-hidden /> Kurse
              </button>
            </form>
          </CardHead>
          {list.length ? (
            <ul className="list">
              {list.map((w) => (
                <li key={w.id} className="row stock-row">
                  <span className="row-main">
                    <span className="row-title">
                      {w.name ?? w.symbol} <span className="muted small">{w.symbol}</span>
                    </span>
                    <span className="row-meta">
                      {w.price != null ? (
                        <span>
                          {n(w.price)} {w.currency}
                        </span>
                      ) : (
                        <span>noch kein Kurs</span>
                      )}
                      <span className={w.dayPct != null && w.dayPct < 0 ? "fin-bad" : "fin-good"}>heute {signed(w.dayPct)}</span>
                      <span>Woche {signed(w.weekPct)}</span>
                      {w.gainPct != null && <span>seit Kauf {signed(w.gainPct)}</span>}
                      {w.error && <span className="fin-bad">{w.error}</span>}
                    </span>
                    <details>
                      <summary className="small muted">Alerts und Bestand</summary>
                      <WatchForm w={w} />
                    </details>
                  </span>
                  <Spark values={w.spark} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState kind="money" title="Noch nichts auf der Watchlist">
              <p className="empty-sub">Füge rechts ein Symbol hinzu, z. B. EUNL.DE für den MSCI World ETF oder AAPL für Apple.</p>
            </EmptyState>
          )}
        </section>
      </div>
      <aside className="stack-lg">
        <section className="card">
          <CardHead area="money" Icon={Plus} title="Wert hinzufügen" />
          <WatchForm />
          <p className="small muted" style={{ marginTop: 10 }}>
            Kurse kommen von Yahoo Finance (ohne Schlüssel), werktags stündlich. Symbole: deutsche Börse mit „.DE“ (z. B. SAP.DE, EUNL.DE), US-Werte ohne Endung (AAPL). Claude kann
            Symbole auch per Suche finden.
          </p>
        </section>
      </aside>
    </div>
  );
}

type W = { id: number; symbol: string; name: string | null; shares: number | null; buyPrice: number | null; alertPct: number; above: number | null; below: number | null };

function WatchForm({ w }: { w?: W }) {
  return (
    <form action={saveWatchAction} className="stack" style={{ marginTop: w ? 10 : 0 }}>
      {w && <input type="hidden" name="id" value={w.id} />}
      <div className="field-row">
        <input className="input" name="symbol" placeholder="Symbol, z. B. EUNL.DE" defaultValue={w?.symbol} required />
        <input className="input" name="name" placeholder="Name (optional)" defaultValue={w?.name ?? ""} />
      </div>
      <div className="field-row">
        <div className="field">
          <label>Stück</label>
          <input className="input" name="shares" inputMode="decimal" defaultValue={n(w?.shares, 4)} />
        </div>
        <div className="field">
          <label>Kaufkurs</label>
          <input className="input" name="buyPrice" inputMode="decimal" defaultValue={n(w?.buyPrice)} />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label>Alert ab ± % am Tag</label>
          <input className="input" name="alertPct" inputMode="decimal" defaultValue={n(w?.alertPct ?? 5)} />
        </div>
        <div className="field">
          <label>Kursziel oben / unten</label>
          <div style={{ display: "flex", gap: 6 }}>
            <input className="input" name="above" inputMode="decimal" placeholder="oben" defaultValue={n(w?.above)} />
            <input className="input" name="below" inputMode="decimal" placeholder="unten" defaultValue={n(w?.below)} />
          </div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="button button-area button-small" type="submit">
          Speichern
        </button>
        {w && (
          <button className="button-outline danger" formAction={deleteWatchAction} type="submit">
            <Trash2 aria-hidden /> Entfernen
          </button>
        )}
      </div>
    </form>
  );
}

// Bargeld

export async function CashTab({ month }: { month: string }) {
  const [c, known] = await Promise.all([money.cashMonth(month), fin.categories()]);
  const used = c.withdrawn ? Math.min(100, (c.spent / c.withdrawn) * 100) : 0;
  return (
    <div className="grid cols-main-side">
      <div className="stack-lg">
        <dl className="fin-kpis">
          <div className="card fin-kpi">
            <dt>Abgehoben</dt>
            <dd>{eur(c.withdrawn)}</dd>
          </div>
          <div className="card fin-kpi">
            <dt>Notiert ausgegeben</dt>
            <dd>{eur(c.spent, 2)}</dd>
          </div>
          <div className="card fin-kpi">
            <dt>Nicht zugeordnet</dt>
            <dd>{eur(c.unexplained)}</dd>
          </div>
        </dl>
        <section className="card">
          <CardHead area="money" Icon={Banknote} title="Barausgaben" />
          {c.withdrawn > 0 && (
            <div className="bar" style={{ marginBottom: 12 }}>
              <div className="bar-fill bar-money" style={{ width: `${used}%` }} />
            </div>
          )}
          {c.byCategory.length > 0 && (
            <p className="small muted" style={{ marginBottom: 8 }}>
              {c.byCategory.map((b) => `${b.category}: ${eur(b.sum, 2)}`).join(" · ")}
            </p>
          )}
          {c.entries.length ? (
            <ul className="list">
              {c.entries.map((e) => (
                <li key={e.id} className="row row-compact">
                  <span className="row-time">{de(e.spentOn).slice(0, 6)}</span>
                  <span className="row-main">
                    <span className="row-title">{e.note ?? "Barausgabe"}</span>
                    {e.category && <span className="row-meta">{e.category}</span>}
                  </span>
                  <span className="fin-tx-amount">{eur(e.amount, 2)}</span>
                  <form action={deleteCashAction}>
                    <input type="hidden" name="id" value={e.id} />
                    <button className="icon-button" type="submit" aria-label="Löschen">
                      <Trash2 aria-hidden />
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState kind="money" title="Noch nichts notiert">
              <p className="empty-sub">Schreib dem Telegram-Bot einfach /bar 12 Döner, dann landet es hier.</p>
            </EmptyState>
          )}
        </section>
      </div>
      <aside className="stack-lg">
        <form action={logCashAction} className="card stack">
          <CardHead area="money" Icon={Plus} title="Barausgabe notieren" />
          <div className="field-row">
            <input className="input" name="amount" inputMode="decimal" placeholder="Betrag €" required />
            <input className="input" type="date" name="day" defaultValue={dayKey(new Date())} />
          </div>
          <input className="input" name="note" placeholder="Wofür? z. B. Döner" />
          <select className="input" name="category" defaultValue="">
            <option value="">Kategorie automatisch</option>
            {known.expense
              .filter((k) => k !== "Bargeld")
              .map((k) => (
                <option key={k}>{k}</option>
              ))}
          </select>
          <button className="button button-area" type="submit">
            Notieren
          </button>
        </form>
      </aside>
    </div>
  );
}
