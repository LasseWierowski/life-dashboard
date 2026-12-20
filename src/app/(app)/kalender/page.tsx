import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { createEventAction } from "@/app/(app)/actions";
import { EventFields, EventRow } from "@/components/events";
import { EmptyState } from "@/components/illustrations";
import { CardHead, PageHead } from "@/components/page-head";
import { WeekGrid } from "@/components/week-grid";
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

const VIEWS = [
  ["tag", "Tag"],
  ["woche", "Woche"],
  ["monat", "Monat"],
] as const;
type View = (typeof VIEWS)[number][0];

type Ev = Awaited<ReturnType<typeof listEvents>>[number];

function weekStart(d: Date) {
  const p = berlinParts(d);
  return fromBerlin(p.year, p.month, p.day - ((p.weekday + 6) % 7));
}

const wdFmt = new Intl.DateTimeFormat("de-DE", { weekday: "short", timeZone: "Europe/Berlin" });
const dayFmt = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Berlin" });
const shortFmt = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "Europe/Berlin" });
const monthFmt = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "Europe/Berlin" });
const timeFmt = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

const minOf = (d: Date) => {
  const p = berlinParts(d);
  return p.hour * 60 + p.minute;
};

/** Termine in Berliner Minuten umrechnen, damit der Browser keine Zeitzone kennen muss. */
function toGrid(events: Ev[]) {
  return events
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
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ ansicht?: string; datum?: string; woche?: string }> }) {
  const q = await searchParams;
  const view: View = VIEWS.some(([v]) => v === q.ansicht) ? (q.ansicht as View) : "woche";
  const asked = q.datum ?? q.woche;
  const anchor = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? parseDateInput(asked) : new Date();
  const today = dayKey(new Date());
  const nowParts = berlinParts(new Date());
  const nowMin = nowParts.hour * 60 + nowParts.minute;
  const ap = berlinParts(anchor);

  // Sichtbarer Bereich und die Sprünge der Pfeile hängen an der Ansicht.
  const span =
    view === "tag"
      ? { start: berlinDay(anchor).start, count: 1, prev: berlinDay(anchor, -1).start, next: berlinDay(anchor, 1).start }
      : view === "woche"
        ? (() => {
            const s = weekStart(anchor);
            return { start: s, count: 7, prev: berlinDay(s, -7).start, next: berlinDay(s, 7).start };
          })()
        : (() => {
            const first = fromBerlin(ap.year, ap.month, 1);
            return { start: weekStart(first), count: 42, prev: fromBerlin(ap.year, ap.month - 1, 1), next: fromBerlin(ap.year, ap.month + 1, 1) };
          })();

  const days = Array.from({ length: span.count }, (_, i) => berlinDay(span.start, i));
  const events = await listEvents(days[0].start, days[days.length - 1].end);
  const upcoming = view === "woche" ? await listEvents(berlinDay().start, berlinDay(new Date(), 60).end) : [];

  const link = (v: View, d: Date) => `/kalender?ansicht=${v}&datum=${dayKey(d)}`;
  const title = view === "tag" ? dayFmt.format(anchor) : view === "woche" ? `${shortFmt.format(days[0].start)} – ${shortFmt.format(days[6].start)}` : monthFmt.format(anchor);

  const gridDays = days.map((d) => ({
    key: dayKey(d.start),
    weekday: wdFmt.format(d.start),
    dayNum: berlinParts(d.start).day,
    today: dayKey(d.start) === today,
    allDay: events.filter((e) => e.allDay && e.startsAt < d.end && (e.endsAt ?? e.startsAt) >= d.start).map((e) => ({ id: e.id, title: e.title })),
  }));

  const upcomingByDay = new Map<string, Ev[]>();
  for (const e of upcoming) upcomingByDay.set(dayKey(e.startsAt), [...(upcomingByDay.get(dayKey(e.startsAt)) ?? []), e]);

  return (
    <>
      <PageHead area="cal" title="Kalender" sub={title}>
        <div className="week-nav">
          <Link href={link(view, span.prev)} className="icon-button" aria-label="Zurück">
            <ChevronLeft aria-hidden />
          </Link>
          <Link href={`/kalender?ansicht=${view}`} className="button-outline">
            Heute
          </Link>
          <Link href={link(view, span.next)} className="icon-button" aria-label="Weiter">
            <ChevronRight aria-hidden />
          </Link>
        </div>
      </PageHead>

      <div className="view-switch">
        {VIEWS.map(([v, label]) => (
          <Link key={v} href={link(v, anchor)} className="view-tab" aria-current={v === view ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </div>

      <details className="card section">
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

      {view === "monat" ? (
        <section className="month section">
          <div className="month-head">
            {days.slice(0, 7).map((d) => (
              <span key={dayKey(d.start)}>{wdFmt.format(d.start)}</span>
            ))}
          </div>
          <div className="month-grid">
            {days.map((d) => {
              const key = dayKey(d.start);
              const p = berlinParts(d.start);
              const here = events.filter((e) => e.startsAt < d.end && (e.endsAt ?? e.startsAt) >= d.start);
              return (
                <Link key={key} href={link("tag", d.start)} className={`month-cell${p.month === ap.month ? "" : " outside"}${key === today ? " today" : ""}`}>
                  <span className="month-num">{p.day}</span>
                  {here.slice(0, 3).map((e) => (
                    <span key={e.id} className={`month-chip${TRAINING.test(e.title) ? " train" : ""}`}>
                      {!e.allDay && <b>{timeFmt.format(e.startsAt)}</b>} {e.title}
                    </span>
                  ))}
                  {here.length > 3 && <span className="month-more">+{here.length - 3} weitere</span>}
                </Link>
              );
            })}
          </div>
        </section>
      ) : (
        <WeekGrid days={gridDays} events={toGrid(events)} firstHour={FIRST_HOUR} lastHour={LAST_HOUR} hourPx={HOUR_PX} nowMin={nowMin} todayKey={today} />
      )}

      {view === "woche" && (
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
      )}
    </>
  );
}
