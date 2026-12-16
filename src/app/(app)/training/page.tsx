import { Dumbbell, History, ListChecks, Minus, Plus, Settings2, Trash2, TriangleAlert } from "lucide-react";
import {
  addSetsAction,
  deleteHabitAction,
  deleteSetAction,
  deleteWorkoutAction,
  habitSetAction,
  habitStepAction,
  logWorkoutAction,
  saveHabitAction,
} from "@/app/(app)/training/actions";
import { EmptyState } from "@/components/illustrations";
import { CardHead, PageHead } from "@/components/page-head";
import * as fit from "@/lib/fitness";
import { dayKey } from "@/lib/time";

const de = (d: string) => new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(d));
const n = (v: number) => v.toLocaleString("de-DE", { maximumFractionDigits: 1 });

export default async function TrainingPage({ searchParams }: { searchParams: Promise<{ typ?: string; fehler?: string }> }) {
  const sp = await searchParams;
  const want = ["push", "pull", "legs"].includes(sp.typ ?? "") ? (sp.typ as "push" | "pull" | "legs") : undefined;
  const [plan, workouts, stats, habits, allHabits] = await Promise.all([
    fit.workoutPlan(want),
    fit.listWorkouts(20),
    fit.trainingStats(28),
    fit.habitsToday(),
    fit.listHabits(true),
  ]);
  const today = dayKey(new Date());

  return (
    <div className="area-fit">
      <PageHead area="fit" title="Fitness" sub={`${stats.thisWeek} Trainings diese Woche · ${n(stats.perWeek)} pro Woche im Schnitt`} />
      {sp.fehler && (
        <p className="card notice area-goals">
          <TriangleAlert aria-hidden /> {sp.fehler}
        </p>
      )}
      <div className="grid cols-main-side">
        <div className="stack-lg">
          <section className="card">
            <CardHead area="fit" Icon={Dumbbell} title={`Nächstes Training: ${plan.label}`}>
              <nav className="chips" style={{ margin: 0 }}>
                {(["push", "pull", "legs"] as const).map((t) => (
                  <a key={t} className="chip" href={`/training?typ=${t}`} aria-current={plan.type === t ? "page" : undefined}>
                    {fit.WORKOUT_LABEL[t]}
                  </a>
                ))}
              </nav>
            </CardHead>
            <div>
              {plan.exercises.map((e) => (
                <div key={e.exercise} className="plan-ex">
                  <span>{e.exercise}</span>
                  <span className="muted">
                    {e.sets} × {e.reps}
                  </span>
                  {e.hint && <small>{e.hint}</small>}
                </div>
              ))}
            </div>
            <form action={logWorkoutAction} className="stack" style={{ marginTop: 14 }}>
              <input type="hidden" name="type" value={plan.type} />
              <div className="field">
                <label htmlFor="sets">Sätze eintragen, eine Übung pro Zeile</label>
                <textarea
                  id="sets"
                  className="input"
                  name="sets"
                  rows={5}
                  placeholder={plan.exercises.map((e) => `${e.exercise} ${e.sets}x${e.reps.split("-")[0]} ${e.prev?.weightKg ?? ""}`.trim()).join("\n")}
                />
              </div>
              <div className="field-row">
                <input className="input" type="date" name="day" defaultValue={today} aria-label="Tag" />
                <input className="input" name="durationMin" inputMode="numeric" placeholder="Dauer (min)" />
              </div>
              <input className="input" name="note" placeholder="Notiz (optional)" />
              <button className="button button-area" type="submit">
                {plan.label}-Training speichern
              </button>
              <p className="small muted">Format: Übung Sätze x Wiederholungen Gewicht, z. B. „Bankdrücken 3x8 60“. Per Telegram geht es mit /satz.</p>
            </form>
          </section>

          <section className="card">
            <CardHead area="fit" Icon={History} title="Verlauf" />
            {workouts.length ? (
              <ul className="list">
                {workouts.map((w) => (
                  <li key={w.id} className="row" style={{ alignItems: "flex-start" }}>
                    <span className="row-main">
                      <span className="row-title">
                        {fit.WORKOUT_LABEL[w.type as fit.WorkoutType]} <span className="muted small">{de(w.day)}</span>
                      </span>
                      <span className="row-meta">
                        {w.sets.length} Übungen{w.volume ? ` · ${n(w.volume)} kg Volumen` : ""}
                        {w.durationMin ? ` · ${w.durationMin} min` : ""}
                        {w.note ? ` · ${w.note}` : ""}
                      </span>
                      <ul className="set-list">
                        {w.sets.map((s) => (
                          <li key={s.id}>
                            <span>{s.exercise}</span>
                            <span className="muted">
                              {s.sets}×{s.reps}
                              {s.weightKg ? ` · ${n(s.weightKg)} kg` : ""}
                            </span>
                            <form action={deleteSetAction}>
                              <input type="hidden" name="id" value={s.id} />
                              <button className="icon-button" type="submit" aria-label={`${s.exercise} löschen`}>
                                <Minus aria-hidden />
                              </button>
                            </form>
                          </li>
                        ))}
                      </ul>
                      <details>
                        <summary className="small muted">Übungen ergänzen</summary>
                        <form action={addSetsAction} className="stack" style={{ marginTop: 8 }}>
                          <input type="hidden" name="id" value={w.id} />
                          <textarea className="input" name="sets" rows={3} placeholder="Seitheben 3x12 10" />
                          <button className="button-outline" type="submit">
                            Hinzufügen
                          </button>
                        </form>
                      </details>
                    </span>
                    <form action={deleteWorkoutAction}>
                      <input type="hidden" name="id" value={w.id} />
                      <button className="icon-button" type="submit" aria-label="Training löschen">
                        <Trash2 aria-hidden />
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState kind="fit" title="Noch kein Training eingetragen">
                Trag oben dein erstes Training ein. Ab dem zweiten Mal schlage ich Zielgewichte vor.
              </EmptyState>
            )}
          </section>
        </div>

        <aside className="stack-lg">
          <section className="card">
            <CardHead area="fit" Icon={ListChecks} title="Gewohnheiten heute" />
            {habits.length ? (
              habits.map((h) => (
                <div key={h.id} className="habit-row">
                  <span>
                    <b>{h.name}</b>{" "}
                    <span className="muted small">
                      {fit.fmtHabit(h, h.value)}
                      {h.remindAt ? ` · ab ${h.remindAt} Uhr` : ""}
                      {h.streak > 1 ? ` · ${h.streak} Tage in Folge` : ""}
                    </span>
                  </span>
                  <span className="habit-week" title="Letzte 7 Tage">
                    {h.week.map((d) => (
                      <i key={d.day} className={`habit-dot${d.met ? " met" : ""}`} />
                    ))}
                  </span>
                  <span className="row-actions">
                    {h.unit && (
                      <form action={habitStepAction}>
                        <input type="hidden" name="id" value={h.id} />
                        <input type="hidden" name="dir" value="-1" />
                        <button className="icon-button" type="submit" aria-label={`${h.name} weniger`}>
                          <Minus aria-hidden />
                        </button>
                      </form>
                    )}
                    <form action={habitStepAction}>
                      <input type="hidden" name="id" value={h.id} />
                      <input type="hidden" name="dir" value={!h.unit && h.done ? "-1" : "1"} />
                      <button className="icon-button" type="submit" aria-label={`${h.name} mehr`}>
                        <Plus aria-hidden />
                      </button>
                    </form>
                  </span>
                  {h.unit && (
                    <div className="bar">
                      <div className="bar-fill bar-area" style={{ width: `${Math.min(100, (h.value / h.target) * 100)}%` }} />
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p className="muted small">Leg unten eine Gewohnheit an.</p>
            )}
            {habits.some((h) => h.unit) && (
              <details style={{ marginTop: 10 }}>
                <summary className="small muted">Wert direkt eintragen</summary>
                {habits
                  .filter((h) => h.unit)
                  .map((h) => (
                    <form key={h.id} action={habitSetAction} className="inline-form" style={{ marginTop: 8 }}>
                      <input type="hidden" name="id" value={h.id} />
                      <input className="input" name="value" inputMode="decimal" placeholder={`${h.name} (${h.unit})`} />
                      <button className="button-outline" type="submit">
                        Setzen
                      </button>
                    </form>
                  ))}
              </details>
            )}
          </section>

          <details className="card">
            <summary className="section-title">
              <Settings2 aria-hidden style={{ width: 15, height: 15, verticalAlign: -2 }} /> Gewohnheiten verwalten
            </summary>
            {allHabits.map((h) => (
              <form key={h.id} action={saveHabitAction} className="stack" style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                <input type="hidden" name="id" value={h.id} />
                <div className="field-row">
                  <input className="input" name="name" defaultValue={h.name} aria-label="Name" />
                  <input className="input" name="unit" defaultValue={h.unit ?? ""} placeholder="Einheit (leer = ja/nein)" aria-label="Einheit" />
                </div>
                <div className="field-row">
                  <input className="input" name="target" defaultValue={h.target} inputMode="decimal" aria-label="Ziel" />
                  <input className="input" name="step" defaultValue={h.step} inputMode="decimal" aria-label="Schritt" />
                </div>
                <div className="field">
                  <label htmlFor={`remindAt-${h.id}`}>Erinnerung ab</label>
                  <input className="input" type="time" id={`remindAt-${h.id}`} name="remindAt" defaultValue={h.remindAt ?? ""} />
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <select className="input" name="active" defaultValue={h.active ? "1" : "0"} aria-label="Aktiv">
                    <option value="1">aktiv</option>
                    <option value="0">pausiert</option>
                  </select>
                  <button className="button-outline" type="submit">
                    Speichern
                  </button>
                  <button className="icon-button" formAction={deleteHabitAction} type="submit" aria-label="Löschen">
                    <Trash2 aria-hidden />
                  </button>
                </div>
              </form>
            ))}
            <form action={saveHabitAction} className="stack" style={{ paddingTop: 12 }}>
              <div className="field-row">
                <input className="input" name="name" placeholder="Neue Gewohnheit" />
                <input className="input" name="unit" placeholder="Einheit, z. B. l" />
              </div>
              <div className="field-row">
                <input className="input" name="target" placeholder="Ziel, z. B. 3" inputMode="decimal" />
                <input className="input" name="step" placeholder="Schritt, z. B. 0,5" inputMode="decimal" />
              </div>
              <div className="field">
                <label htmlFor="remindAt-new">Erinnerung ab (optional)</label>
                <input className="input" type="time" id="remindAt-new" name="remindAt" />
                <small className="muted">Ab dieser Uhrzeit kommt alle 30 Minuten eine Telegram-Nachricht, bis du abhakst.</small>
              </div>
              <button className="button button-area button-small" type="submit">
                Anlegen
              </button>
            </form>
          </details>
        </aside>
      </div>
    </div>
  );
}
