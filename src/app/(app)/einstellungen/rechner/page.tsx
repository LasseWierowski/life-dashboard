import { ShoppingCart } from "lucide-react";
import Link from "next/link";
import { applyCalculationAction, planToShoppingAction } from "@/app/(app)/einstellungen/actions";
import { PageHead } from "@/components/page-head";
import { getWeightPlan, weightHistory } from "@/lib/nutrition";
import { buildDayPlan, calculate } from "@/lib/plan";
import { ACTIVITIES, type Activity, getSettings, SEX_LABEL, SEXES, type Sex } from "@/lib/settings";

const nf = new Intl.NumberFormat("de-DE");
const g = (v: number) => `${Math.round(v)} g`;
const dec = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");
const numOf = (v: string | undefined, fallback: number) => {
  const n = Number((v ?? "").replace(",", "."));
  return v && !isNaN(n) ? n : fallback;
};

type Params = { sex?: string; age?: string; height?: string; weight?: string; activity?: string; rate?: string; protein?: string; fat?: string; meals?: string };

export default async function CalculatorPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [q, s, plan, wh] = await Promise.all([searchParams, getSettings(), getWeightPlan(), weightHistory(90)]);

  const thisYear = new Date().getFullYear();
  const def = {
    sex: (SEXES as readonly string[]).includes(q.sex ?? "") ? (q.sex as Sex) : s.sex,
    age: Math.round(numOf(q.age, s.birthYear ? thisYear - s.birthYear : 25)),
    height: numOf(q.height, s.heightCm ?? 180),
    weight: numOf(q.weight, wh.latest?.kg ?? plan.startKg),
    activity: (ACTIVITIES.map((a) => a.key) as readonly string[]).includes(q.activity ?? "") ? (q.activity as Activity) : s.activity,
    rate: numOf(q.rate, plan.rateKgPerMonth),
    protein: numOf(q.protein, s.proteinPerKg),
    fat: numOf(q.fat, Math.round(s.fatShare * 100)),
    meals: Math.round(numOf(q.meals, s.mealsPerDay)),
  };

  const done = q.weight != null || q.age != null;
  const calc = done
    ? calculate({
        sex: def.sex,
        age: def.age,
        heightCm: def.height,
        weightKg: def.weight,
        activity: def.activity,
        rateKgPerMonth: def.rate,
        proteinPerKg: def.protein,
        fatShare: def.fat / 100,
      })
    : null;
  const day = calc ? await buildDayPlan(calc.target, def.meals) : null;

  return (
    <>
      <PageHead area="food" title="Rechner" sub="Aus deinen Angaben Kalorien, Makros und ein Tagesplan" />

      <div className="grid cols-main-side">
        <div className="stack-lg">
          <form method="get" className="stack-lg">
            <section>
              <div className="block-head">
                <h2 className="block-title">Deine Angaben</h2>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="sex">Geschlecht</label>
                  <select className="input" id="sex" name="sex" defaultValue={def.sex}>
                    {SEXES.map((x) => (
                      <option key={x} value={x}>
                        {SEX_LABEL[x]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="age">Alter</label>
                  <input className="input" id="age" name="age" inputMode="numeric" defaultValue={def.age} />
                </div>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="height">Größe in cm</label>
                  <input className="input" id="height" name="height" inputMode="decimal" defaultValue={def.height} />
                </div>
                <div className="field">
                  <label htmlFor="weight">Gewicht in kg</label>
                  <input className="input" id="weight" name="weight" inputMode="decimal" defaultValue={def.weight} />
                  <small className="muted">{wh.latest ? `Letzte Wiegung: ${dec(wh.latest.kg)} kg` : "Noch keine Wiegung eingetragen."}</small>
                </div>
              </div>
              <div className="field">
                <label htmlFor="activity">Wie aktiv bist du?</label>
                <select className="input" id="activity" name="activity" defaultValue={def.activity}>
                  {ACTIVITIES.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label} – {a.hint}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="rate">Tempo kg im Monat</label>
                  <input className="input" id="rate" name="rate" inputMode="decimal" defaultValue={def.rate} />
                  <small className="muted">Positiv baut auf, negativ nimmt ab, 0 hält.</small>
                </div>
                <div className="field">
                  <label htmlFor="meals">Mahlzeiten am Tag</label>
                  <select className="input" id="meals" name="meals" defaultValue={def.meals}>
                    {[2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="protein">Protein g je kg</label>
                  <input className="input" id="protein" name="protein" inputMode="decimal" defaultValue={def.protein} />
                </div>
                <div className="field">
                  <label htmlFor="fat">Fettanteil in %</label>
                  <input className="input" id="fat" name="fat" inputMode="decimal" defaultValue={def.fat} />
                </div>
              </div>
              <button className="button button-area" type="submit">
                Ausrechnen
              </button>
            </section>
          </form>

          {calc && (
            <section>
              <div className="block-head">
                <h2 className="block-title">Dein Tagesziel</h2>
              </div>
              <div className="figs">
                <div className="fig">
                  <span className="fig-label">Grundumsatz</span>
                  <b className="fig-value">{nf.format(calc.bmr)}</b>
                  <span className="fig-unit">kcal</span>
                </div>
                <div className="fig">
                  <span className="fig-label">Bedarf mit Bewegung</span>
                  <b className="fig-value">{nf.format(calc.tdee)}</b>
                  <span className="fig-unit">kcal</span>
                </div>
                <div className="fig">
                  <span className="fig-label">{calc.delta >= 0 ? "Überschuss" : "Defizit"}</span>
                  <b className="fig-value">
                    {calc.delta >= 0 ? "+" : ""}
                    {nf.format(calc.delta)}
                  </b>
                  <span className="fig-unit">kcal</span>
                </div>
                <div className="fig">
                  <span className="fig-label">Ziel</span>
                  <b className="fig-value">{nf.format(calc.target.kcal)}</b>
                  <span className="fig-unit">kcal am Tag</span>
                </div>
              </div>

              <dl className="meta-list" style={{ marginTop: 20 }}>
                <dt>Protein</dt>
                <dd className="num">
                  {g(calc.target.protein)} ({dec(def.protein)} g je kg)
                </dd>
                <dt>Fett</dt>
                <dd className="num">
                  {g(calc.target.fat)} ({Math.round(def.fat)} % der Kalorien)
                </dd>
                <dt>Kohlenhydrate</dt>
                <dd className="num">{g(calc.target.carbs)}</dd>
              </dl>

              {calc.notes.map((n) => (
                <p key={n} className="small muted" style={{ marginTop: 10 }}>
                  {n}
                </p>
              ))}

              <form action={applyCalculationAction} style={{ marginTop: 16 }}>
                <input type="hidden" name="kcal" value={calc.target.kcal} />
                <input type="hidden" name="protein" value={calc.target.protein} />
                <input type="hidden" name="fat" value={calc.target.fat} />
                <input type="hidden" name="carbs" value={calc.target.carbs} />
                <input type="hidden" name="rate" value={def.rate} />
                <button className="button button-area" type="submit">
                  Als Tagesziel übernehmen
                </button>
              </form>
            </section>
          )}

          {day && (
            <section>
              <div className="block-head">
                <h2 className="block-title">Essensplan für einen Tag</h2>
              </div>
              {day.problems.map((p) => (
                <p key={p} className="small muted">
                  {p}
                </p>
              ))}
              {day.meals.map((m) => (
                <div key={`${m.slot}-${m.targetKcal}`} className="card stack" style={{ marginBottom: 12 }}>
                  <div className="block-head">
                    <h3 className="card-head-title">{m.label}</h3>
                    <span className="num small muted">{nf.format(m.macros.kcal)} kcal</span>
                  </div>
                  {m.recipe ? (
                    <p className="small">
                      <b>{dec(m.recipe.servings)} Portionen</b> <Link href={`/essen/rezepte/${m.recipe.id}`}>{m.recipe.name}</Link>
                    </p>
                  ) : (
                    <ul className="rows">
                      {m.items.map((it) => (
                        <li key={it.name} className="row">
                          <span className="row-main">
                            <span className="row-title">{it.name}</span>
                            <span className="row-meta">{nf.format(it.macros.kcal)} kcal</span>
                          </span>
                          <span className="row-tail num">{g(it.grams)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="small muted num">
                    {g(m.macros.protein)} Protein · {g(m.macros.fat)} Fett · {g(m.macros.carbs)} Kohlenhydrate
                  </p>
                </div>
              ))}

              {day.meals.length > 0 && (
                <>
                  <dl className="meta-list">
                    <dt>Tag gesamt</dt>
                    <dd className="num">
                      {nf.format(day.total.kcal)} kcal von {nf.format(day.target.kcal)}
                    </dd>
                    <dt>Protein</dt>
                    <dd className="num">
                      {g(day.total.protein)} von {g(day.target.protein)}
                    </dd>
                    <dt>Fett</dt>
                    <dd className="num">
                      {g(day.total.fat)} von {g(day.target.fat)}
                    </dd>
                    <dt>Kohlenhydrate</dt>
                    <dd className="num">
                      {g(day.total.carbs)} von {g(day.target.carbs)}
                    </dd>
                  </dl>

                  <form action={planToShoppingAction} style={{ marginTop: 16 }}>
                    <input type="hidden" name="kcal" value={calc?.target.kcal ?? 0} />
                    <input type="hidden" name="protein" value={calc?.target.protein ?? 0} />
                    <input type="hidden" name="fat" value={calc?.target.fat ?? 0} />
                    <input type="hidden" name="carbs" value={calc?.target.carbs ?? 0} />
                    <input type="hidden" name="meals" value={def.meals} />
                    <button className="button button-outline" type="submit">
                      <ShoppingCart aria-hidden /> Auf die Einkaufsliste
                    </button>
                  </form>
                </>
              )}
            </section>
          )}
        </div>

        <aside className="stack-lg">
          <section className="card stack">
            <h2 className="card-head-title">Wie gerechnet wird</h2>
            <p className="small muted">
              Grundumsatz nach Mifflin-St Jeor, mal dem Faktor für deine Aktivität. Dazu kommt, was dein Tempo verlangt: ein Kilo Körpermasse sind rund 7.700 kcal,
              verteilt auf einen Monat.
            </p>
            <p className="small muted">Der Essensplan nimmt zuerst deine eigenen Rezepte und füllt nur den Rest aus einzelnen Lebensmitteln.</p>
          </section>
          <section className="card stack">
            <h2 className="card-head-title">Zurück</h2>
            <p className="small">
              <Link href="/einstellungen">Einstellungen</Link>
            </p>
            <p className="small">
              <Link href="/essen">Essen und Rezepte</Link>
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
