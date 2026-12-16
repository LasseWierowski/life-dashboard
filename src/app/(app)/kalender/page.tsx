import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { createEventAction } from "@/app/(app)/actions";
import { EventFields, EventRow } from "@/components/events";
import { WeekGrid } from "@/components/week-grid";
import { EmptyState } from "@/components/illustrations";
import { CardHead, PageHead } from "@/components/page-head";
import { listEvents } from "@/lib/services";
import { berlinDay, berlinParts, dayKey, fmtDay, fromBerlin, parseDateInput } from "@/lib/time";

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
  const wdFmt = new Intl.DateTimeFormat("de-DE", { weekday: "short", timeZone: "Europe/Berlin" });
  const nowParts = berlinParts(new Date());
  const nowMin = nowParts.hour * 60 + nowParts.minute;
  const minOf = (d: Date) => {
    const p = berlinParts(d);
    return p.hour * 60 + p.minute;
  };
  const gridDays = days.map((d) => ({
    key: dayKey(d.start),
    weekday: wdFmt.format(d.start),
    dayNum: berlinParts(d.start).day,
    today: dayKey(d.start) === today,
    allDay: weekEvents.filter((e) => e.allDay && e.startsAt < d.end && (e.endsAt ?? e.startsAt) >= d.start).map((e) => ({ id: e.id, title: e.title })),
  }));
  const gridEvents = weekEvents
    .filter((e) => !e.allDay)
    .map((e) => {
      const startMin = Math.max(FIRST_HOUR * 60, minOf(e.startsAt));
      const endRaw = e.endsAt ? minOf(e.endsAt) : startMin + 60;
      return {
        id: e.id,
        title: e.title,
        day: dayKey(e.startsAt),
        startMin,
        endMin: Math.min(LAST_HOUR * 60, Math.max(startMin + 30, endRaw)),
        train: TRAINING.test(e.title),
      };
    });
  const range = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "Europe/Berlin" });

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

      <WeekGrid days={gridDays} events={gridEvents} firstHour={FIRST_HOUR} lastHour={LAST_HOUR} hourPx={HOUR_PX} nowMin={nowMin} todayKey={today} />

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
