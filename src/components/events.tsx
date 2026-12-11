import Link from "next/link";
import type { events } from "@/db/schema";
import { fmtTime, toLocalInput } from "@/lib/time";

type Event = typeof events.$inferSelect;

export function EventRow({ event }: { event: Event }) {
  return (
    <li className="row">
      <span className="row-time">{event.allDay ? "ganztägig" : fmtTime(event.startsAt)}</span>
      <Link href={`/kalender/${event.id}`} className="row-main">
        <span className="row-title">{event.title}</span>
        <span className="row-meta">
          {event.endsAt && !event.allDay && <span>bis {fmtTime(event.endsAt)}</span>}
          {event.location && <span>{event.location}</span>}
        </span>
      </Link>
    </li>
  );
}

export function EventFields({ event }: { event?: Event }) {
  return (
    <>
      <div className="field-row">
        <div className="field">
          <label htmlFor="startsAt">Beginn</label>
          <input className="input" type="datetime-local" id="startsAt" name="startsAt" required defaultValue={toLocalInput(event?.startsAt)} />
        </div>
        <div className="field">
          <label htmlFor="endsAt">Ende</label>
          <input className="input" type="datetime-local" id="endsAt" name="endsAt" defaultValue={toLocalInput(event?.endsAt)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="location">Ort</label>
        <input className="input" id="location" name="location" defaultValue={event?.location ?? ""} />
      </div>
      <label className="checkbox">
        <input type="checkbox" name="allDay" defaultChecked={event?.allDay} /> Ganztägig
      </label>
    </>
  );
}
