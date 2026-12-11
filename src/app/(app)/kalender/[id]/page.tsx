import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteEventAction, updateEventAction } from "@/app/(app)/actions";
import { EventFields } from "@/components/events";
import { getEvent } from "@/lib/services";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const event = await getEvent(Number((await params).id));
  if (!event) notFound();

  return (
    <>
      <Link href="/kalender" className="back">
        ← Kalender
      </Link>
      <h1 className="page-title">Termin bearbeiten</h1>
      <form action={updateEventAction} className="card stack" style={{ marginTop: 16 }}>
        <input type="hidden" name="id" value={event.id} />
        <div className="field">
          <label htmlFor="title">Titel</label>
          <input className="input" id="title" name="title" required defaultValue={event.title} />
        </div>
        <EventFields event={event} />
        <div className="field">
          <label htmlFor="notes">Notizen</label>
          <textarea className="input" id="notes" name="notes" rows={4} defaultValue={event.notes ?? ""} />
        </div>
        <button className="button" type="submit">
          Speichern
        </button>
      </form>
      <form action={deleteEventAction}>
        <input type="hidden" name="id" value={event.id} />
        <button className="button-ghost danger" type="submit">
          Termin löschen
        </button>
      </form>
    </>
  );
}
