import Link from "next/link";
import { PageHead } from "@/components/page-head";
import { monthlyReview } from "@/lib/coach";
import { currentMonth, shiftMonth } from "@/lib/finance";

const eur = (v: number) => `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(v)} €`;
const nf = new Intl.NumberFormat("de-DE");
const kg = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ monat?: string }> }) {
  const now = currentMonth();
  const asked = (await searchParams).monat;
  const month = asked && /^\d{4}-\d{2}$/.test(asked) && asked <= now ? asked : shiftMonth(now, -1);
  const r = await monthlyReview(month);
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);

  return (
    <>
      <PageHead area="today" title="Rückblick" sub={`${r.days} Tage, an ${r.food.logged} davon etwas eingetragen`} />

      <div className="day-nav">
        <Link href={`/rueckblick?monat=${prev}`} aria-label="Vorheriger Monat">
          ‹
        </Link>
        <span>{r.label}</span>
        {next <= now ? (
          <Link href={`/rueckblick?monat=${next}`} aria-label="Nächster Monat">
            ›
          </Link>
        ) : (
          <span className="day-nav-placeholder" />
        )}
      </div>

      <dl className="figs" style={{ "--fig-cols": 4 } as React.CSSProperties}>
        <div className="fig">
          <dt>Ø Kalorien</dt>
          <dd>{nf.format(r.food.avgKcal)}</dd>
          <small>
            von <span className="plan">{nf.format(r.food.target.kcal)}</span> · Ziel {r.food.kcalHit}× erreicht
          </small>
        </div>
        <div className="fig">
          <dt>Ø Protein</dt>
          <dd>{r.food.avgProtein} g</dd>
          <small>
            von <span className="plan">{r.food.target.protein} g</span> · Ziel {r.food.proteinHit}× erreicht
          </small>
        </div>
        <div className="fig">
          <dt>Trainings</dt>
          <dd>{r.training.total}</dd>
          <small>{r.training.volume ? `${nf.format(r.training.volume)} kg Volumen` : "kein Volumen erfasst"}</small>
        </div>
        <div className="fig">
          <dt>Gespart</dt>
          <dd>{eur(r.money.saved)}</dd>
          <small>
            {eur(r.money.inflow)} rein, {eur(r.money.outflow)} raus
          </small>
        </div>
      </dl>

      <div className="grid cols-2" style={{ margin: "36px 0" }}>
        <section>
          <div className="block-head">
            <h2 className="block-title">Gewicht</h2>
            <Link className="block-link" href="/essen#gewicht">
              Verlauf
            </Link>
          </div>
          {r.weight.last ? (
            <>
              <div className="figure-row">
                <span className="figure-big">{kg(r.weight.last.kg)} kg</span>
                <span className="small muted">
                  {r.weight.delta != null ? `${r.weight.delta >= 0 ? "+" : ""}${kg(r.weight.delta)} kg im Monat` : "nur ein Eintrag"} ·{" "}
                  <span className="plan">
                    Plan {r.weight.planPerMonth > 0 ? "+" : ""}
                    {kg(r.weight.planPerMonth)} kg/Monat
                  </span>
                </span>
              </div>
              <p className="small muted">
                {r.weight.count} Einträge{r.weight.first && r.weight.last !== r.weight.first ? `, von ${kg(r.weight.first.kg)} kg auf ${kg(r.weight.last.kg)} kg` : ""} · Ziel {kg(r.weight.goalKg)} kg
              </p>
            </>
          ) : (
            <p className="small muted">In dem Monat nichts gewogen.</p>
          )}

          <div className="block-head" style={{ marginTop: 28 }}>
            <h2 className="block-title">Training</h2>
            <Link className="block-link" href="/training">
              Training
            </Link>
          </div>
          <dl className="meta-list">
            <dt>Push</dt>
            <dd>{r.training.byType.push}</dd>
            <dt>Pull</dt>
            <dd>{r.training.byType.pull}</dd>
            <dt>Legs</dt>
            <dd>{r.training.byType.legs}</dd>
            {r.training.byType.other > 0 && (
              <>
                <dt>Sonstiges</dt>
                <dd>{r.training.byType.other}</dd>
              </>
            )}
            <dt>Aufgaben erledigt</dt>
            <dd>{r.tasksDone}</dd>
          </dl>
        </section>

        <section>
          <div className="block-head">
            <h2 className="block-title">Gewohnheiten</h2>
            <Link className="block-link" href="/gewohnheiten">
              Gewohnheiten
            </Link>
          </div>
          {r.habits.length ? (
            r.habits.map((h) => (
              <div key={h.id} className="habit-row">
                <span>
                  <b>{h.name}</b> <span className="muted small">an {h.met} von {h.days} Tagen am Ziel</span>
                </span>
                <span className="num">{Math.round((h.met / h.days) * 100)} %</span>
                <div className="bar">
                  <div className="bar-fill bar-area" style={{ width: `${Math.min(100, (h.met / h.days) * 100)}%` }} />
                </div>
              </div>
            ))
          ) : (
            <p className="small muted">Keine Gewohnheiten angelegt.</p>
          )}
        </section>
      </div>

      <section>
        <div className="block-head">
          <h2 className="block-title">Geld</h2>
          <Link className="block-link" href={`/finanzen?monat=${month}`}>
            Finanzen
          </Link>
        </div>
        {r.money.over.length ? (
          <ul className="rows">
            {r.money.over.map((b) => (
              <li key={b.name} className="row">
                <span className="row-main">
                  <span className="row-title">{b.name}</span>
                  <span className="row-meta">
                    <span className="neg">
                      {eur(b.actual)} von {eur(b.monthly)}
                    </span>
                  </span>
                </span>
                <span className="row-tail num neg">+{eur(b.actual - b.monthly)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted">Alle Budgets eingehalten.</p>
        )}
      </section>
    </>
  );
}
