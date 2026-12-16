import { Minus, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { deleteHabitAction, habitSetAction, habitStepAction, saveHabitAction } from "@/app/(app)/gewohnheiten/actions";
import { EmptyState } from "@/components/illustrations";
import { CardHead, PageHead } from "@/components/page-head";
import * as fit from "@/lib/fitness";
import { berlinDay, dayKey, fmtDay } from "@/lib/time";

const shift = (d: string, days: number) => dayKey(berlinDay(new Date(`${d}T12:00:00Z`), days).start);

export default async function HabitsPage({ searchParams }: { searchParams: Promise<{ tag?: string }> }) {
  const today = dayKey(new Date());
  const asked = (await searchParams).tag;
  // Nur ein gültiger Tag in der Vergangenheit, sonst heute.
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked <= today ? asked : today;
  const date = new Date(`${day}T12:00:00Z`);

  const [habits, allHabits] = await Promise.all([fit.habitsToday(date), fit.listHabits(true)]);
  const done = habits.filter((h) => h.done).length;
  const paused = allHabits.filter((h) => !h.active).length;
  const isToday = day === today;

  return (
    <>
      <PageHead
        area="habits"
        title="Gewohnheiten"
        sub={habits.length ? `${done} von ${habits.length} ${isToday ? "heute" : "an dem Tag"} erledigt${paused ? `, ${paused} pausiert` : ""}` : "Noch keine angelegt"}
      />

      <div className="grid cols-main-side">
        <div className="stack-lg">
          <div className="day-nav">
            <Link href={`/gewohnheiten?tag=${shift(day, -1)}`} aria-label="Vorheriger Tag">
              ‹
            </Link>
            <span>{isToday ? "Heute" : fmtDay(date)}</span>
            {isToday ? (
              <span className="day-nav-placeholder" />
            ) : (
              <Link href={shift(day, 1) === today ? "/gewohnheiten" : `/gewohnheiten?tag=${shift(day, 1)}`} aria-label="Nächster Tag">
                ›
              </Link>
            )}
            {!isToday && (
              <Link className="small" href="/gewohnheiten">
                Zu heute
              </Link>
            )}
          </div>

          <section>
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
                        <input type="hidden" name="day" value={day} />
                        <input type="hidden" name="dir" value="-1" />
                        <button className="icon-button" type="submit" disabled={h.value <= 0} aria-label={`${h.name} weniger`}>
                          <Minus aria-hidden />
                        </button>
                      </form>
                    )}
                    <form action={habitStepAction}>
                      <input type="hidden" name="id" value={h.id} />
                      <input type="hidden" name="day" value={day} />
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
              <EmptyState kind="done" title="Noch keine Gewohnheit">
                Leg rechts deine erste an. Mit einer Uhrzeit meldet sich der Bot, bis du abhakst.
              </EmptyState>
            )}
            {habits.some((h) => h.unit) && (
              <details style={{ marginTop: 12 }}>
                <summary className="small muted">Wert direkt eintragen</summary>
                {habits
                  .filter((h) => h.unit)
                  .map((h) => (
                    <form key={h.id} action={habitSetAction} className="inline-form" style={{ marginTop: 8 }}>
                      <input type="hidden" name="id" value={h.id} />
                      <input type="hidden" name="day" value={day} />
                      <input className="input" name="value" inputMode="decimal" placeholder={`${h.name} (${h.unit})`} />
                      <button className="button-outline" type="submit">
                        Setzen
                      </button>
                    </form>
                  ))}
              </details>
            )}
          </section>

          {allHabits.length > 0 && (
            <section>
              <div className="block-head">
                <h2 className="block-title">Bearbeiten</h2>
              </div>
              {allHabits.map((h) => (
                <form key={h.id} action={saveHabitAction} className="stack" style={{ padding: "12px 0", borderBottom: "1px solid var(--line)" }}>
                  <input type="hidden" name="id" value={h.id} />
                  <div className="field-row">
                    <input className="input" name="name" defaultValue={h.name} aria-label="Name" />
                    <input className="input" name="unit" defaultValue={h.unit ?? ""} placeholder="Einheit (leer = ja/nein)" aria-label="Einheit" />
                  </div>
                  <div className="field-row">
                    <input className="input" name="target" defaultValue={h.target} inputMode="decimal" aria-label="Ziel" />
                    <input className="input" name="step" defaultValue={h.step} inputMode="decimal" aria-label="Schritt" />
                  </div>
                  <div className="field-row">
                    <div className="field">
                      <label htmlFor={`remindAt-${h.id}`}>Erinnerung ab</label>
                      <input className="input" type="time" id={`remindAt-${h.id}`} name="remindAt" defaultValue={h.remindAt ?? ""} />
                    </div>
                    <div className="field">
                      <label htmlFor={`active-${h.id}`}>Status</label>
                      <select className="input" id={`active-${h.id}`} name="active" defaultValue={h.active ? "1" : "0"}>
                        <option value="1">aktiv</option>
                        <option value="0">pausiert</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="button-outline" type="submit">
                      Speichern
                    </button>
                    <button className="icon-button" formAction={deleteHabitAction} type="submit" aria-label={`${h.name} löschen`}>
                      <Trash2 aria-hidden />
                    </button>
                  </div>
                </form>
              ))}
            </section>
          )}
        </div>

        <aside>
          <form action={saveHabitAction} className="card stack">
            <CardHead area="habits" Icon={Plus} title="Neue Gewohnheit" />
            <input className="input" name="name" placeholder="z. B. Kreatin" required autoComplete="off" />
            <input className="input" name="unit" placeholder="Einheit, z. B. l (leer = ja/nein)" />
            <div className="field-row">
              <input className="input" name="target" placeholder="Ziel, z. B. 3" inputMode="decimal" aria-label="Ziel" />
              <input className="input" name="step" placeholder="Schritt, z. B. 0,5" inputMode="decimal" aria-label="Schritt" />
            </div>
            <div className="field">
              <label htmlFor="remindAt-new">Erinnerung ab (optional)</label>
              <input className="input" type="time" id="remindAt-new" name="remindAt" />
              <small className="muted">Ab dieser Uhrzeit kommt alle 30 Minuten eine Telegram-Nachricht, bis du abhakst.</small>
            </div>
            <button className="button button-area" type="submit">
              Anlegen
            </button>
          </form>
        </aside>
      </div>
    </>
  );
}
