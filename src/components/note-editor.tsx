"use client";

import { Eye } from "lucide-react";
import { useState } from "react";
import { Markdown } from "./markdown";

type Note = { id?: number; title: string; body: string; tags: string[]; folder: string | null; goalId: number | null; source: string | null };

/** Markdown-Editor mit Live-Vorschau (Desktop nebeneinander, mobil darunter). */
export function NoteEditor({
  note,
  goals,
  folders,
  action,
  submitLabel,
}: {
  note: Note;
  goals: { id: number; title: string }[];
  folders: string[];
  action: (f: FormData) => Promise<void>;
  submitLabel: string;
}) {
  const [body, setBody] = useState(note.body);
  const [title, setTitle] = useState(note.title);
  return (
    <form action={action} className="editor">
      <div className="card stack">
        {note.id && <input type="hidden" name="id" value={note.id} />}
        <input className="input note-title-input" name="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titel" required aria-label="Titel" />
        <textarea className="input" name="body" value={body} onChange={(e) => setBody(e.target.value)} placeholder="# Überschrift&#10;&#10;Text in **Markdown** …" aria-label="Inhalt" />
        <div className="field-row">
          <input className="input" name="tags" defaultValue={note.tags.join(", ")} placeholder="Tags, mit Komma" aria-label="Tags" />
          <input className="input" name="folder" defaultValue={note.folder ?? ""} placeholder="Ordner" list="note-folders" aria-label="Ordner" />
        </div>
        <datalist id="note-folders">
          {folders.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
        <div className="field-row">
          <select className="input" name="goalId" defaultValue={note.goalId ?? ""} aria-label="Goal">
            <option value="">Kein Goal</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
          <input className="input" name="source" defaultValue={note.source ?? ""} placeholder="Quelle (URL)" aria-label="Quelle" />
        </div>
        <button className="button button-area area-know" type="submit">
          {submitLabel}
        </button>
      </div>
      <div className="card note-preview">
        <div className="card-head area-know">
          <span className="card-head-icon">
            <Eye aria-hidden />
          </span>
          <h2 className="card-head-title">Vorschau</h2>
        </div>
        {title && <h1 className="preview-title">{title}</h1>}
        {body.trim() ? <Markdown text={body} /> : <p className="muted">Noch kein Inhalt.</p>}
      </div>
    </form>
  );
}
