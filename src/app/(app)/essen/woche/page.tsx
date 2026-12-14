import { CalendarRange, Check, ChevronLeft, ChevronRight, ShoppingBasket, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { addPlanEntryAction, logPlannedAction, proposeWeekAction, removePlanEntryAction, weekToShoppingAction } from "@/app/(app)/essen/actions";
import { EmptyState } from "@/components/illustrations";
import { PageHead } from "@/components/page-head";
import { addDays, fmtDayShort, getWeek, weekStart } from "@/lib/mealplan";
import { SLOT_LABEL, type Slot } from "@/lib/nutrition";
import { dayKey } from "@/lib/time";

const fmtN = (n: number) => new Intl.NumberFormat("de-DE").format(Math.round(n));

export default async function WeekPlanPage({ searchParams }: { searchParams: Promise<{ von?: string; fehler?: string }> }) {
  const sp = await searchParams;
  const today = dayKey(new Date());
  const monday = weekStart(sp.von && /^\d{4}-\d{2}-\d{2}$/.test(sp.von) ? sp.von : today);
  const week = await getWeek(monday);
  const share = Math.round(week.target.kcal * 0.55);

  return (
    <div className="area-food">
      <PageHead area="food" title="Wochenplan" sub={`Woche ab ${fmtDayShort(monday)} · Mittag und Abend sollten zusammen etwa ${fmtN(share)} kcal bringen`}>
        <Link className="button-outline" href="/essen">
          Zurück zu Essen
        </Link>
      </PageHead>
      {sp.fehler && (
        <p className="card notice area-goals">
          <TriangleAlert aria-hidden /> {sp.fehler}
        </p>
      )}
      <div className="fin-month-nav">
        <Link className="icon-button" href={`/essen/woche?von=${addDays(monday, -7)}`} aria-label="Vorwoche">
          <ChevronLeft aria-hidden />
        </Link>
        <strong>
          {fmtDayShort(monday)} bis {fmtDayShort(addDays(monday, 6))}
        </strong>
        <Link className="icon-button" href={`/essen/woche?von=${addDays(monday, 7)}`} aria-label="Nächste Woche">
          <ChevronRight aria-hidden />
        </Link>
        <form action={proposeWeekAction}>
          <input type="hidden" name="monday" value={monday} />
          <button className="button-outline" type="submit">
            <Sparkles aria-hidden /> {week.empty ? "Plan vorschlagen" : "Neu vorschlagen"}
          </button>
        </form>
        {!week.empty && (
          <form action={weekToShoppingAction}>
            <input type="hidden" name="monday" value={monday} />
            <button className="button-outline" type="submit">
              <ShoppingBasket aria-hidden /> Einkaufsliste
            </button>
          </form>
        )}
      </div>

      {week.empty && (
        <section className="card" style={{ marginBottom: 16 }}>
          <EmptyState kind="food" title="Noch nichts geplant">
            Mit „Plan vorschlagen“ verteile ich deine Rezepte proteinreich auf die Woche. Danach kannst du alles anpassen und mit einem Klick die Einkaufsliste machen.
          </EmptyState>
        </section>
      )}

      <div className="week-grid">
        {week.days.map((d) => (
          <section key={d.day} className="card week-day">
            <h3>
              {fmtDayShort(d.day)}
              <span>
                {fmtN(d.kcal)} kcal · {d.protein} g P
              </span>
            </h3>
            <ul className="list">
              {d.items.map((i) => (
                <li key={i.id} className="row row-compact" style={{ padding: "6px 0" }}>
                  <span className="row-main">
                    <span className="row-title">{i.name}</span>
                    <span className="row-meta">
                      {SLOT_LABEL[i.slot as Slot]} · {String(i.servings).replace(".", ",")} Port. · {fmtN(i.kcal)} kcal
                    </span>
                  </span>
                  {d.day <= today && (
                    <form action={logPlannedAction}>
                      <input type="hidden" name="id" value={i.id} />
                      <button className="icon-button" type="submit" aria-label={`${i.name} als gegessen eintragen`} title="Gegessen">
                        <Check aria-hidden />
                      </button>
                    </form>
                  )}
                  <form action={removePlanEntryAction}>
                    <input type="hidden" name="id" value={i.id} />
                    <button className="icon-button" type="submit" aria-label={`${i.name} entfernen`}>
                      <Trash2 aria-hidden />
                    </button>
                  </form>
                </li>
              ))}
            </ul>
            <details>
              <summary className="small muted">Rezept hinzufügen</summary>
              <form action={addPlanEntryAction} className="stack" style={{ marginTop: 8 }}>
                <input type="hidden" name="day" value={d.day} />
                <select className="input" name="recipeId" aria-label="Rezept">
                  {week.recipes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({fmtN(r.perServing.kcal)} kcal)
                    </option>
                  ))}
                </select>
                <div className="field-row">
                  <select className="input" name="slot" defaultValue="dinner" aria-label="Mahlzeit">
                    {(Object.keys(SLOT_LABEL) as Slot[]).map((s) => (
                      <option key={s} value={s}>
                        {SLOT_LABEL[s]}
                      </option>
                    ))}
                  </select>
                  <input className="input" name="servings" defaultValue="1" inputMode="decimal" aria-label="Portionen" />
                </div>
                <button className="button-outline" type="submit">
                  Hinzufügen
                </button>
              </form>
            </details>
          </section>
        ))}
      </div>
      <p className="small muted" style={{ marginTop: 16 }}>
        <CalendarRange aria-hidden style={{ width: 14, height: 14, verticalAlign: -2 }} /> Sonntags um 18 Uhr schickt dir der Bot den Wochenrückblick mit einem Button für den neuen
        Plan.
      </p>
    </div>
  );
}
