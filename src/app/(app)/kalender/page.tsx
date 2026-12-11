import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { createEventAction } from "@/app/(app)/actions";
import { EventFields, EventRow } from "@/components/events";
import { EmptyState } from "@/components/illustrations";
import { CardHead, PageHead } from "@/components/page-head";
import { listEvents } from "@/lib/services";
import { berlinDay, berlinParts, dayKey, fmtDay, fmtTime, fromBerlin, parseDateInput } from "@/lib/time";

const REMIND = [
  ["", "Keine Erinnerung"],
  ["10", "10 Minuten vorher"],
  ["30", "30 Minuten vorher"],
  ["60", "1 Stunde vorher"],
  ["1440", "1 Tag vorher"],
];

const FIRST_HOUR = 6;
const LAST_HOUR = 24;
const HOUR_PX = 48;
const TRAINING = /\b(push|pull|legs|beine|training|gym)\b/i;

type Ev = Awaited<ReturnType<typeof listEvents>>[number];

function weekStart(d: Date) {
  const p = berlinParts(d);
  return fromBerlin(p.year, p.month, p.day - ((p.weekday + 6) % 7));
}

const hourOf = (d: Date) => {
  const p = berlinParts(d);
  return p.hour + p.minute / 60;
};

/** Termine eines Tages in Spalten aufteilen, damit Überschneidungen nebeneinander stehen. */
function layoutDay(evs: Ev[]) {
  const lanes: number[] = [];
  const placed = evs.map((e) => {
    const start = Math.max(FIRST_HOUR, hourOf(e.startsAt));
    const end = Math.min(LAST_HOUR, Math.max(start + 0.5, e.endsAt ? hourOf(e.endsAt) || LAST_HOUR : start + 1));
    let lane = lanes.findIndex((l) => l <= start);
    if (lane < 0) lane = lanes.push(0) - 1;
    lanes[lane] = end;
    return { e, start, end, lane };
  });
  return placed.map((p) => ({ ...p, lanes: lanes.length }));
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ woche?: string }> }) {
  const w = (await searchParams).woche;
  const start = weekStart(w && /^\d{4}-\d{2}-\d{2}$/.test(w) ? parseDateInput(w) : new Date());
  const days = Array.from({ length: 7 }, (_, i) => berlinDay(start, i));
  const today = dayKey(new Date());
  const [weekEvents, upcoming] = await Promise.all([listEvents(days[0].start, days[6].end), listEvents(berlinDay().start, berlinDay(new Date(), 60).end)]);
  const upcomingByDay = new Map<string, Ev[]>();
  for (const e of upcoming) upcomingByDay.set(dayKey(e.startsAt), [...(upcomingByDay.get(dayKey(e.startsAt)) ?? []), e]);
  const prev = dayKey(berlinDay(start, -7).start);
  const next = dayKey(berlinDay(start, 7).start);
  const nowH = hourOf(new Date());
  const range = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "Europe/Berlin" });
  const wd = new Intl.DateTimeFormat("de-DE", { weekday: "short", timeZone: "Europe/Berlin" });

  return (
    <>
      <PageHead area="cal" title="Kalender" sub={<span className="mobile-hidden">{`${range.format(days[0].start)} – ${range.format(days[6].start)}`}</span>}>
        <div className="week-nav mobile-hidden">
          <Link href={`/kalender?woche=${prev}`} className="icon-button" aria-label="Vorherige Woche">
            <ChevronLeft aria-hidden />
          </Link>
          <Link href="/kalender" className="button-outline">
            Heute
          </Link>
          <Link href={`/kalender?woche=${next}`} className="icon-button" aria-label="Nächste Woche">
            <ChevronRight aria-hidden />
          </Link>
        </div>
      </PageHead>

      <details className="card section-first">
        <summary className="list-reset">
          <CardHead area="cal" Icon={CalendarPlus} title="Neuer Termin" />
        </summary>
        <form action={createEventAction} className="stack">
          <input className="input" name="title" placeholder="Titel" required autoComplete="off" />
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
          <button className="button button-area area-cal" type="submit">
            Termin anlegen
          </button>
        </form>
      </details>

      <div className="week mobile-hidden section" style={{ ["--hour" as string]: `${HOUR_PX}px` }}>
        <div className="week-corner" />
        {days.map((d) => (
          <div key={dayKey(d.start)} className={`week-head${dayKey(d.start) === today ? " today" : ""}`}>
            {wd.format(d.start)}
            <strong>{berlinParts(d.start).day}</strong>
          </div>
        ))}
        <div className="week-corner">ganzt.</div>
        {days.map((d) => (
          <div key={dayKey(d.start)} className="week-allday">
            {weekEvents
              .filter((e) => e.allDay && e.startsAt < d.end && (e.endsAt ?? e.startsAt) >= d.start)
              .map((e) => (
                <Link key={e.id} href={`/kalender/${e.id}`} className="week-chip">
                  {e.title}
                </Link>
              ))}
          </div>
        ))}
        <div className="week-times" style={{ height: (LAST_HOUR - FIRST_HOUR) * HOUR_PX }}>
          {Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => (
            <span key={i} className="week-time" style={{ top: i * HOUR_PX }}>
              {i === 0 ? "" : `${FIRST_HOUR + i}:00`}
            </span>
          ))}
        </div>
        {days.map((d) => {
          const key = dayKey(d.start);
          const evs = weekEvents.filter((e) => !e.allDay && dayKey(e.startsAt) === key);
          return (
            <div key={key} className={`week-col${key === today ? " today" : ""}`} style={{ height: (LAST_HOUR - FIRST_HOUR) * HOUR_PX }}>
              {layoutDay(evs).map(({ e, start: s, end, lane, lanes }) => (
                <Link
                  key={e.id}
                  href={`/kalender/${e.id}`}
                  className={`week-ev${TRAINING.test(e.title) ? " week-ev-train" : ""}`}
                  style={{
                    top: (s - FIRST_HOUR) * HOUR_PX + 1,
                    height: Math.max(22, (end - s) * HOUR_PX - 2),
                    left: `calc(${(lane / lanes) * 100}% + 3px)`,
                    width: `calc(${100 / lanes}% - 6px)`,
                    right: "auto",
                  }}
                >
                  <span className="week-ev-time">
                    {fmtTime(e.startsAt)}
                    {e.endsAt ? `–${fmtTime(e.endsAt)}` : ""}
                  </span>
                  {e.title}
                </Link>
              ))}
              {key === today && nowH >= FIRST_HOUR && <div className="week-now" style={{ top: (nowH - FIRST_HOUR) * HOUR_PX }} />}
            </div>
          );
        })}
      </div>

      <div className="desktop-hidden">
        {upcomingByDay.size === 0 && (
          <div className="card section">
            <EmptyState kind="cal" title="Keine Termine in den nächsten 60 Tagen" />
          </div>
        )}
        {[...upcomingByDay.values()].map((list) => (
          <section key={dayKey(list[0].startsAt)} className="section">
            <h2 className="section-title">{fmtDay(list[0].startsAt)}</h2>
            <ul className="list card">
              {list.map((e) => (
                <EventRow key={e.id} event={e} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
