import { ArrowLeft, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createNoteAction, deleteNoteAction, updateNoteAction } from "@/app/(app)/wissen/actions";
import { IndexStatus } from "@/components/knowledge-ui";
import { NoteEditor } from "@/components/note-editor";
import { PageHead } from "@/components/page-head";
import { hasMistral } from "@/lib/mistral";
import { facets, getNote } from "@/lib/knowledge";
import { listGoals } from "@/lib/services";
import { fmtShort } from "@/lib/time";

export default async function NotePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ordner?: string }> }) {
  const { id } = await params;
  const isNew = id === "neu";
  const note = isNew ? null : await getNote(Number(id));
  if (!isNew && !note) notFound();
  const [goals, f] = await Promise.all([listGoals("active"), facets()]);
  const folder = (await searchParams).ordner ?? null;

  return (
    <>
      <Link href="/wissen" className="back inline-icon">
        <ArrowLeft aria-hidden /> Wissen
      </Link>
      <PageHead area="know" title={note ? note.title : "Neue Notiz"} sub={note ? <>Bearbeitet {fmtShort(note.updatedAt)} · <IndexStatus status={note.indexStatus} mistral={hasMistral()} /></> : "Markdown wird rechts als Vorschau angezeigt."}>
        {note && (
          <form action={deleteNoteAction}>
            <input type="hidden" name="id" value={note.id} />
            <button className="button-outline danger" type="submit">
              <Trash2 aria-hidden /> Löschen
            </button>
          </form>
        )}
      </PageHead>
      <NoteEditor
        note={note ?? { title: "", body: "", tags: [], folder, goalId: null, source: null }}
        goals={goals.map((g) => ({ id: g.id, title: g.title }))}
        folders={f.folders}
        action={note ? updateNoteAction : createNoteAction}
        submitLabel={note ? "Speichern" : "Notiz anlegen"}
      />
    </>
  );
}
