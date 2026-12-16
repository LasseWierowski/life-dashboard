import { CalendarRange, Calculator } from "lucide-react";
import Link from "next/link";
import { saveSettingsAction } from "@/app/(app)/einstellungen/actions";
import { AREAS } from "@/components/areas";
import { PageHead } from "@/components/page-head";
import { requireUser } from "@/lib/auth";
import { getTarget, getWeightPlan } from "@/lib/nutrition";
import { ACTIVITIES, getSettings, SEX_LABEL, SEXES, START_PAGES, THEME_LABEL, THEMES } from "@/lib/settings";
import { getChatId } from "@/lib/telegram";

const pageLabel = (href: string) => AREAS.find((a) => a.href === href)?.label ?? href;
const MEALS = [2, 3, 4, 5];

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ uebernommen?: string }> }) {
  const [user, s, chatId, target, plan, params] = await Promise.all([
    requireUser(),
    getSettings(),
    getChatId(),
    getTarget(),
    getWeightPlan(),
    searchParams,
  ]);

  return (
    <>
      <PageHead area="today" title="Einstellungen" sub={`Angemeldet als ${user.username}`} />

      {params.uebernommen && <p className="lead">Die Ziele aus dem Rechner stehen jetzt unten unter Ernährungsziele.</p>}

      <div className="grid cols-main-side">
        <form action={saveSettingsAction} className="stack-lg">
          <section>
            <div className="block-head">
              <h2 className="block-title">Profil</h2>
            </div>
            <div className="field">
              <label htmlFor="name">Vorname</label>
              <input className="input" id="name" name="name" defaultValue={s.name} placeholder="Lasse" maxLength={40} autoComplete="given-name" />
              <small className="muted">Damit spricht dich der Telegram-Bot an.</small>
            </div>
            <label className="toggle-row">
              <span>
                <b>Mit Namen ansprechen</b>
                <span className="small muted" style={{ display: "block" }}>
                  „Hey {s.name || "Lasse"}, Kreatin war um 09:00 dran“ statt nur der Meldung.
                </span>
              </span>
              <input type="checkbox" name="greetByName" defaultChecked={s.greetByName} />
            </label>
          </section>

          <section>
            <div className="block-head">
              <h2 className="block-title">Körper</h2>
            </div>
            <p className="small muted">Grundlage für den Rechner. Dein aktuelles Gewicht kommt aus der letzten Wiegung, das musst du hier nicht pflegen.</p>
            <div className="field-row">
              <div className="field">
                <label htmlFor="sex">Geschlecht</label>
                <select className="input" id="sex" name="sex" defaultValue={s.sex}>
                  {SEXES.map((x) => (
                    <option key={x} value={x}>
                      {SEX_LABEL[x]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="birthYear">Geburtsjahr</label>
                <input className="input" id="birthYear" name="birthYear" inputMode="numeric" placeholder="2003" defaultValue={s.birthYear ?? ""} />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="heightCm">Größe in cm</label>
                <input className="input" id="heightCm" name="heightCm" inputMode="decimal" placeholder="180" defaultValue={s.heightCm ?? ""} />
              </div>
              <div className="field">
                <label htmlFor="activity">Aktivität</label>
                <select className="input" id="activity" name="activity" defaultValue={s.activity}>
                  {ACTIVITIES.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label} – {a.hint}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section>
            <div className="block-head">
              <h2 className="block-title">Ernährungsziele</h2>
              <Link className="block-link" href="/einstellungen/rechner">
                Ausrechnen lassen
              </Link>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="kcal">kcal am Tag</label>
                <input className="input" id="kcal" name="kcal" inputMode="decimal" defaultValue={target.kcal} />
              </div>
              <div className="field">
                <label htmlFor="protein">Protein g</label>
                <input className="input" id="protein" name="protein" inputMode="decimal" defaultValue={target.protein} />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="carbs">Kohlenhydrate g</label>
                <input className="input" id="carbs" name="carbs" inputMode="decimal" defaultValue={target.carbs} />
              </div>
              <div className="field">
                <label htmlFor="fat">Fett g</label>
                <input className="input" id="fat" name="fat" inputMode="decimal" defaultValue={target.fat} />
              </div>
            </div>
          </section>

          <section>
            <div className="block-head">
              <h2 className="block-title">Gewichtsplan</h2>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="startKg">Startgewicht kg</label>
                <input className="input" id="startKg" name="startKg" inputMode="decimal" defaultValue={plan.startKg} />
              </div>
              <div className="field">
                <label htmlFor="startDate">Start am</label>
                <input className="input" id="startDate" name="startDate" type="date" defaultValue={plan.startDate} />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="goalKg">Zielgewicht kg</label>
                <input className="input" id="goalKg" name="goalKg" inputMode="decimal" defaultValue={plan.goalKg} />
              </div>
              <div className="field">
                <label htmlFor="rate">Tempo kg im Monat</label>
                <input className="input" id="rate" name="rate" inputMode="decimal" defaultValue={plan.rateKgPerMonth} />
                <small className="muted">Positiv baut auf, negativ nimmt ab.</small>
              </div>
            </div>
          </section>

          <section>
            <div className="block-head">
              <h2 className="block-title">Wie der Rechner verteilt</h2>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="proteinPerKg">Protein g je kg</label>
                <input className="input" id="proteinPerKg" name="proteinPerKg" inputMode="decimal" defaultValue={s.proteinPerKg} />
                <small className="muted">1,6 bis 2,2 ist der übliche Bereich beim Muskelaufbau.</small>
              </div>
              <div className="field">
                <label htmlFor="fatShare">Fettanteil in %</label>
                <input className="input" id="fatShare" name="fatShare" inputMode="decimal" defaultValue={Math.round(s.fatShare * 100)} />
                <small className="muted">Der Rest der Kalorien geht in Kohlenhydrate.</small>
              </div>
            </div>
            <div className="field">
              <label htmlFor="mealsPerDay">Mahlzeiten am Tag</label>
              <select className="input" id="mealsPerDay" name="mealsPerDay" defaultValue={s.mealsPerDay}>
                {MEALS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section>
            <div className="block-head">
              <h2 className="block-title">Darstellung</h2>
            </div>
            <div className="field">
              <label htmlFor="theme">Thema</label>
              <select className="input" id="theme" name="theme" defaultValue={s.theme}>
                {THEMES.map((t) => (
                  <option key={t} value={t}>
                    {THEME_LABEL[t]}
                  </option>
                ))}
              </select>
              <small className="muted">„Wie das System“ folgt der Einstellung von Handy oder Rechner.</small>
            </div>
            <div className="field">
              <label htmlFor="startPage">Startseite nach dem Anmelden</label>
              <select className="input" id="startPage" name="startPage" defaultValue={s.startPage}>
                {START_PAGES.map((p) => (
                  <option key={p} value={p}>
                    {pageLabel(p)}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section>
            <div className="block-head">
              <h2 className="block-title">Telegram</h2>
            </div>
            <p className="small muted">{chatId ? "Ein Chat ist verbunden, der Bot schreibt dir." : "Noch kein Chat verbunden. Schreib dem Bot einmal /start."}</p>
            <label className="toggle-row">
              <span>
                <b>Wochenrückblick sonntags</b>
                <span className="small muted" style={{ display: "block" }}>
                  18 Uhr, mit Knöpfen für Wochenplan und Einkaufsliste.
                </span>
              </span>
              <input type="checkbox" name="weeklyReview" defaultChecked={s.weeklyReview} />
            </label>
            <label className="toggle-row">
              <span>
                <b>Monatsrückblick am Monatsersten</b>
                <span className="small muted" style={{ display: "block" }}>
                  9 Uhr, der Rückblick auf den vergangenen Monat.
                </span>
              </span>
              <input type="checkbox" name="monthlyReview" defaultChecked={s.monthlyReview} />
            </label>
          </section>

          <button className="button button-area" type="submit">
            Speichern
          </button>
        </form>

        <aside className="stack-lg">
          <section className="card stack">
            <h2 className="card-head-title">Rechner</h2>
            <p className="small muted">Ein paar Angaben, und du bekommst Kalorien, Makros und einen Tagesplan aus deinen eigenen Rezepten.</p>
            <Link className="button button-area" href="/einstellungen/rechner">
              <Calculator aria-hidden /> Ziele ausrechnen
            </Link>
          </section>

          <section className="card stack">
            <h2 className="card-head-title">Rückblicke</h2>
            <p className="small muted">Wie ein Monat gelaufen ist: Essen, Gewicht, Training, Gewohnheiten und Geld auf einer Seite.</p>
            <Link className="button button-outline" href="/rueckblick">
              <CalendarRange aria-hidden /> Monatsrückblick öffnen
            </Link>
          </section>

          <section className="card stack">
            <h2 className="card-head-title">Woanders eingestellt</h2>
            <p className="small">
              <Link href="/alerts">Kalorien-Coach und Alerts</Link> – wann sich der Bot meldet und bei welchen Schwellen
            </p>
            <p className="small">
              <Link href="/finanzen?tab=plan">Monatsplan und Budgets</Link>
            </p>
            <p className="small">
              <Link href="/gewohnheiten">Gewohnheiten und ihre Erinnerungszeiten</Link>
            </p>
            <p className="small">
              <Link href="/essen">Lebensmittel und Rezepte</Link>
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
