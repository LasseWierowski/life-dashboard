import { CalendarRange, ChefHat, Plus, Scale, Target, Trash2 } from "lucide-react";
import Link from "next/link";
import {
  createFoodAction,
  createRecipeAction,
  deleteMealAction,
  deleteWeightAction,
  logFoodAction,
  logOffFoodAction,
  logQuickAction,
  logWeightAction,
  setTargetsAction,
} from "@/app/(app)/essen/actions";
import { EmptyState } from "@/components/illustrations";
import { fmt, KcalRing, MacroBars, WeightChart } from "@/components/nutrition";
import { CardHead, PageHead } from "@/components/page-head";
import * as nut from "@/lib/nutrition";
import { berlinDay, dayKey, fmtDay, parseDateInput } from "@/lib/time";

type Search = { tag?: string; q?: string; online?: string };

function SlotSelect({ value }: { value: nut.Slot }) {
  return (
    <select className="input" name="slot" defaultValue={value} aria-label="Mahlzeit">
      {nut.SLOTS.map((s) => (
        <option key={s} value={s}>
          {nut.SLOT_LABEL[s]}
        </option>
      ))}
    </select>
  );
}

const fmtDate = (d: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(d));

export default async function FoodPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const today = dayKey(new Date());
  const day = sp.tag && /^\d{4}-\d{2}-\d{2}$/.test(sp.tag) ? sp.tag : today;
  const q = sp.q?.trim() ?? "";
  const online = sp.online === "1";
  const dayDate = parseDateInput(day);
  const prev = dayKey(berlinDay(dayDate, -1).start);
  const next = dayKey(berlinDay(dayDate, 1).start);

  const [data, recipes, weight, plan, search] = await Promise.all([
    nut.nutritionDay(day),
    nut.listRecipes(),
    nut.weightHistory(120),
    nut.getWeightPlan(),
    q ? nut.searchFoods(q, { online }) : null,
  ]);
  const slot = day === today ? nut.defaultSlot() : "lunch";
  const href = (params: string) => `/essen${params ? `?${params}` : ""}`;

  return (
    <>
      <PageHead area="food" title="Essen" sub={`${fmt(data.totals.kcal)} von ${fmt(data.target.kcal)} kcal`}>
        <Link className="button-outline" href="/essen/woche">
          <CalendarRange aria-hidden /> Wochenplan
        </Link>
      </PageHead>
      <div className="grid cols-main-side area-food">
      <div className="stack-lg">
      <div className="day-nav">
        <Link href={href(`tag=${prev}`)} aria-label="Vorheriger Tag">
          ‹
        </Link>
        <span>{day === today ? "Heute" : fmtDay(dayDate)}</span>
        {day !== today ? (
          <Link href={href(next === today ? "" : `tag=${next}`)} aria-label="Nächster Tag">
            ›
          </Link>
        ) : (
          <span className="day-nav-placeholder" />
        )}
      </div>

      <section className="card summary">
        <KcalRing eaten={data.totals.kcal} target={data.target.kcal} />
        <div className="summary-side">
          <p className="summary-rest">
            {data.remaining.kcal > 0 ? (
              <>
                Noch <strong>{fmt(data.remaining.kcal)} kcal</strong> und <strong>{fmt(Math.round(data.remaining.protein))} g Protein</strong>
              </>
            ) : (
              <strong>Kalorienziel erreicht</strong>
            )}
          </p>
          <MacroBars totals={data.totals} target={data.target} />
        </div>
      </section>

      {nut.SLOTS.map((s) => {
        const logs = data.bySlot[s];
        const kcal = logs.reduce((sum, l) => sum + l.kcal, 0);
        return (
          <section key={s} className="section">
            <div className="section-head">
              <h2 className="section-title">{nut.SLOT_LABEL[s]}</h2>
              {kcal > 0 && <span className="muted small">{fmt(kcal)} kcal</span>}
            </div>
            {logs.length ? (
              <ul className="list card">
                {logs.map((l) => (
                  <li key={l.id} className="row">
                    <div className="row-main">
                      <span className="row-title">{l.label}</span>
                      <span className="row-meta">
                        {l.grams != null && <span>{fmt(l.grams)} g</span>}
                        {l.servings != null && <span>{fmt(l.servings)} Portion{l.servings === 1 ? "" : "en"}</span>}
                        <span>{fmt(l.kcal)} kcal</span>
                        <span>{fmt(Math.round(l.protein))} g P</span>
                      </span>
                    </div>
                    <form action={deleteMealAction}>
                      <input type="hidden" name="id" value={l.id} />
                      <button className="icon-button" aria-label={`${l.label} löschen`}>
                        <Trash2 aria-hidden />
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-slot muted">Nichts geloggt.</p>
            )}
          </section>
        );
      })}

      </div>
      <aside className="stack-lg">
      <section id="hinzufuegen">
        <div className="card stack">
          <CardHead area="food" Icon={Plus} title="Hinzufügen" />
          <form action="/essen#hinzufuegen" className="stack">
            {day !== today && <input type="hidden" name="tag" value={day} />}
            <div className="inline-form">
              <input className="input" name="q" defaultValue={q} placeholder="Lebensmittel oder Barcode suchen…" autoComplete="off" aria-label="Suche" />
              <button className="button button-small" type="submit">
                Suchen
              </button>
            </div>
            <label className="checkbox">
              <input type="checkbox" name="online" value="1" defaultChecked={online} /> Auch bei Open Food Facts suchen
            </label>
          </form>

          {search && (
            <div className="results">
              {search.local.length === 0 && search.online.length === 0 && <p className="muted small">Keine Treffer{online ? "" : " in deinen Lebensmitteln"}.</p>}
              {search.local.map((f) => (
                <form key={f.id} action={logFoodAction} className="result">
                  <input type="hidden" name="foodId" value={f.id} />
                  <input type="hidden" name="day" value={day} />
                  <div className="result-main result-with-thumb">
                    {f.imagePath ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/images/${f.imagePath}`} alt="" className="thumb" loading="lazy" />
                    ) : null}
                    <span className="result-text">
                    <span>{f.name}</span>
                    <span className="muted small">
                      {f.brand ? `${f.brand} · ` : ""}
                      {fmt(f.kcal)} kcal · {fmt(f.protein)} g P je 100 g
                    </span>
                    </span>
                  </div>
                  <div className="result-controls">
                    <input className="input input-grams" name="grams" inputMode="decimal" defaultValue={f.portionG ?? 100} aria-label="Gramm" />
                    <span className="muted small">g</span>
                    <SlotSelect value={slot} />
                    <button className="button button-small" type="submit">
                      Loggen
                    </button>
                  </div>
                </form>
              ))}
              {search.online.map((f) => (
                <form key={f.barcode} action={logOffFoodAction} className="result">
                  <input type="hidden" name="barcode" value={f.barcode} />
                  <input type="hidden" name="day" value={day} />
                  <div className="result-main">
                    <span>
                      {f.name} <span className="badge">OFF</span>
                    </span>
                    <span className="muted small">
                      {f.brand ? `${f.brand} · ` : ""}
                      {fmt(f.kcal)} kcal · {fmt(f.protein)} g P je 100 g
                    </span>
                  </div>
                  <div className="result-controls">
                    <input className="input input-grams" name="grams" inputMode="decimal" defaultValue={f.portionG ?? 100} aria-label="Gramm" />
                    <span className="muted small">g</span>
                    <SlotSelect value={slot} />
                    <button className="button button-small" type="submit">
                      Übernehmen
                    </button>
                  </div>
                </form>
              ))}
              {search.onlineError && <p className="error">{search.onlineError}</p>}
            </div>
          )}

          <div className="quick">
            <span className="muted small">Schnell</span>
            {[100, 250, 500].map((k) => (
              <form key={k} action={logQuickAction}>
                <input type="hidden" name="kcal" value={k} />
                <input type="hidden" name="label" value="Snack" />
                <input type="hidden" name="slot" value="snack" />
                <input type="hidden" name="day" value={day} />
                <button className="chip chip-button" type="submit">
                  +{k} kcal
                </button>
              </form>
            ))}
          </div>

          <details>
            <summary className="muted">Eigener Eintrag (kcal)</summary>
            <form action={logQuickAction} className="stack" style={{ marginTop: 12 }}>
              <input type="hidden" name="day" value={day} />
              <input className="input" name="label" placeholder="Bezeichnung, z. B. Döner" autoComplete="off" aria-label="Bezeichnung" />
              <div className="field-row">
                <input className="input" name="kcal" inputMode="decimal" placeholder="kcal" required aria-label="kcal" />
                <input className="input" name="protein" inputMode="decimal" placeholder="Protein g" aria-label="Protein in g" />
              </div>
              <SlotSelect value={slot} />
              <button className="button" type="submit">
                Loggen
              </button>
            </form>
          </details>

          <details>
            <summary className="muted">Neues Lebensmittel anlegen</summary>
            <form action={createFoodAction} className="stack" style={{ marginTop: 12 }}>
              <input className="input" name="name" placeholder="Name" required autoComplete="off" aria-label="Name" />
              <input className="input" name="brand" placeholder="Marke (optional)" autoComplete="off" aria-label="Marke" />
              <p className="muted small">Nährwerte je 100 g</p>
              <div className="field-row">
                <input className="input" name="kcal" inputMode="decimal" placeholder="kcal" required aria-label="kcal je 100 g" />
                <input className="input" name="protein" inputMode="decimal" placeholder="Protein g" aria-label="Protein je 100 g" />
              </div>
              <div className="field-row">
                <input className="input" name="carbs" inputMode="decimal" placeholder="Kohlenhydrate g" aria-label="Kohlenhydrate je 100 g" />
                <input className="input" name="fat" inputMode="decimal" placeholder="Fett g" aria-label="Fett je 100 g" />
              </div>
              <input className="input" name="portionG" inputMode="decimal" placeholder="Übliche Portion in g (optional)" aria-label="Portion in g" />
              <button className="button" type="submit">
                Anlegen
              </button>
            </form>
          </details>
        </div>
      </section>

      <section id="rezepte">
        <CardHead area="food" Icon={ChefHat} title="Rezepte" />
        {recipes.length > 0 ? (
          <div className="recipe-cards">
            {recipes.map((r) => (
              <Link key={r.id} href={`/essen/rezepte/${r.id}`} className="recipe-card">
                {r.imagePath ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/images/${r.imagePath}`} alt="" className="recipe-card-img" loading="lazy" />
                ) : (
                  <span className="recipe-card-img">
                    <ChefHat aria-hidden />
                  </span>
                )}
                <span className="recipe-card-body">
                  <strong>{r.name}</strong>
                  <span>
                    {fmt(r.perServing.kcal)} kcal · {fmt(Math.round(r.perServing.protein))} g P pro Portion
                  </span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="card">
            <EmptyState kind="food" title="Noch keine Rezepte" />
          </div>
        )}
        <form action={createRecipeAction} className="inline-form" style={{ marginTop: 12 }}>
          <input className="input" name="name" placeholder="Neues Rezept…" required autoComplete="off" aria-label="Rezeptname" />
          <input className="input input-grams" name="servings" inputMode="decimal" defaultValue={1} aria-label="Portionen" />
          <button className="button button-small" type="submit">
            Anlegen
          </button>
        </form>
      </section>

      <section id="gewicht">
        <div className="card stack">
          <CardHead area="food" Icon={Scale} title="Gewicht" />
          <div className="weight-stats">
            <div>
              <span className="muted small">Aktuell</span>
              <strong>{weight.latest ? `${fmt(weight.latest.kg)} kg` : "–"}</strong>
            </div>
            <div>
              <span className="muted small">Plan heute</span>
              <strong>{fmt(weight.plannedToday)} kg</strong>
            </div>
            <div>
              <span className="muted small">Tempo</span>
              <strong>{weight.pace != null ? `${weight.pace > 0 ? "+" : ""}${fmt(weight.pace)} kg/Monat` : "–"}</strong>
              <span className="muted small">Plan +{fmt(plan.rateKgPerMonth)}</span>
            </div>
          </div>
          <div>
            <div className="macro-head">
              <span className="small">
                {fmt(plan.startKg)} → {fmt(plan.goalKg)} kg
              </span>
              <span className="muted small">{weight.progressPct} %</span>
            </div>
            <div className="bar">
              <div className="bar-fill bar-protein" style={{ width: `${weight.progressPct}%` }} />
            </div>
            {weight.deltaToPlan != null && (
              <p className="muted small" style={{ marginTop: 6 }}>
                {Math.abs(weight.deltaToPlan) < 0.3
                  ? "Genau im Plan."
                  : weight.deltaToPlan > 0
                    ? `${fmt(weight.deltaToPlan)} kg über Plan – etwas langsamer machen.`
                    : `${fmt(-weight.deltaToPlan)} kg unter Plan – etwas mehr essen.`}
              </p>
            )}
          </div>
          <WeightChart history={weight} />
          <form action={logWeightAction} className="inline-form">
            <input className="input" name="kg" inputMode="decimal" placeholder="kg" required aria-label="Gewicht in kg" />
            <input className="input" type="date" name="date" defaultValue={today} aria-label="Datum" />
            <button className="button button-small" type="submit">
              Eintragen
            </button>
          </form>
          {weight.entries.length > 0 && (
            <details>
              <summary className="muted">Verlauf ({weight.entries.length})</summary>
              <ul className="list">
                {weight.entries
                  .slice()
                  .reverse()
                  .map((e) => (
                    <li key={e.date} className="row row-compact">
                      <span className="row-main">
                        {fmtDate(e.date)}: {fmt(e.kg)} kg <span className="muted small">(Plan {fmt(e.planned)})</span>
                      </span>
                      <form action={deleteWeightAction}>
                        <input type="hidden" name="date" value={e.date} />
                        <button className="icon-button" aria-label={`Eintrag ${e.date} löschen`}>
                          <Trash2 aria-hidden />
                        </button>
                      </form>
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </div>
      </section>

      <details id="ziele">
        <summary className="list-reset card">
          <CardHead area="food" Icon={Target} title="Ziele" />
        </summary>
        <form action={setTargetsAction} className="card stack">
          <div className="field-row">
            <div className="field">
              <label htmlFor="t-kcal">kcal pro Tag</label>
              <input className="input" id="t-kcal" name="kcal" inputMode="decimal" defaultValue={data.target.kcal} />
            </div>
            <div className="field">
              <label htmlFor="t-protein">Protein g</label>
              <input className="input" id="t-protein" name="protein" inputMode="decimal" defaultValue={data.target.protein} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="t-carbs">Kohlenhydrate g</label>
              <input className="input" id="t-carbs" name="carbs" inputMode="decimal" defaultValue={data.target.carbs} />
            </div>
            <div className="field">
              <label htmlFor="t-fat">Fett g</label>
              <input className="input" id="t-fat" name="fat" inputMode="decimal" defaultValue={data.target.fat} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="t-start">Startgewicht kg</label>
              <input className="input" id="t-start" name="startKg" inputMode="decimal" defaultValue={plan.startKg} />
            </div>
            <div className="field">
              <label htmlFor="t-start-date">Start am</label>
              <input className="input" id="t-start-date" type="date" name="startDate" defaultValue={plan.startDate} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="t-goal">Zielgewicht kg</label>
              <input className="input" id="t-goal" name="goalKg" inputMode="decimal" defaultValue={plan.goalKg} />
            </div>
            <div className="field">
              <label htmlFor="t-rate">Plan kg/Monat</label>
              <input className="input" id="t-rate" name="rate" inputMode="decimal" defaultValue={plan.rateKgPerMonth} />
            </div>
          </div>
          <p className="muted small">Makroziele gelten ab heute; frühere Tage behalten ihr Ziel.</p>
          <button className="button" type="submit">
            Speichern
          </button>
        </form>
      </details>
      </aside>
      </div>
    </>
  );
}
