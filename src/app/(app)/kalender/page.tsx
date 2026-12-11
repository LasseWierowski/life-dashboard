import { createEventAction } from "@/app/(app)/actions";
import { EventFields, EventRow } from "@/components/events";
import { listEvents } from "@/lib/services";
import { berlinDay, dayKey, fmtDay } from "@/lib/time";

const REMIND = [
  ["", "Keine Erinnerung"],
  ["10", "10 Minuten vorher"],
  ["30", "30 Minuten vorher"],
  ["60", "1 Stunde vorher"],
  ["1440", "1 Tag vorher"],
];

export default async function CalendarPage() {
  const events = await listEvents(berlinDay().start, berlinDay(new Date(), 60).end);
  const days = new Map<string, typeof events>();
  for (const e of events) {
    const k = dayKey(e.startsAt);
    days.set(k, [...(days.get(k) ?? []), e]);
  }

  return (
    <>
      <h1 className="page-title">Kalender</h1>
      <p className="page-sub">Die nächsten 60 Tage</p>

      <form action={createEventAction} className="card stack">
        <input className="input" name="title" placeholder="Neuer Termin…" required autoComplete="off" />
        <EventFields />
        <div className="field">
          <label htmlFor="remind">Erinnerung</label>
          <select className="input" id="remind" name="remind" defaultValue="30">
            {REMIND.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <button className="button" type="submit">
          Termin anlegen
        </button>
      </form>

      {days.size === 0 && <p className="card muted section">Keine Termine.</p>}
      {[...days.values()].map((list) => (
        <section key={dayKey(list[0].startsAt)} className="section">
          <h2 className="section-title">{fmtDay(list[0].startsAt)}</h2>
          <ul className="list card">
            {list.map((e) => (
              <EventRow key={e.id} event={e} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
