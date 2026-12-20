"use client";

import { ArrowDown, ArrowUp, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { saveWidgetsAction } from "@/app/(app)/actions";
import { WIDGETS } from "@/lib/widgets";

/** Kacheln sortieren und ein- oder ausblenden. Gespeichert wird erst beim Absenden. */
export function WidgetEditor({ active }: { active: string[] }) {
  const [list, setList] = useState(active);
  const hidden = WIDGETS.filter((w) => !list.includes(w.key));

  const move = (i: number, d: number) =>
    setList((l) => {
      const n = [...l];
      const j = i + d;
      if (j < 0 || j >= n.length) return l;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  return (
    <form action={saveWidgetsAction} className="card stack">
      <input type="hidden" name="widgets" value={list.join(",")} />

      <ul className="editor-list">
        {list.map((key, i) => {
          const def = WIDGETS.find((w) => w.key === key);
          if (!def) return null;
          return (
            <li key={key} className="editor-row">
              <span className="row-main">
                <span className="row-title">{def.label}</span>
                <span className="row-meta">{def.hint}</span>
              </span>
              <span className="editor-tools">
                <button type="button" className="icon-button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`${def.label} nach oben`}>
                  <ArrowUp aria-hidden />
                </button>
                <button type="button" className="icon-button" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`${def.label} nach unten`}>
                  <ArrowDown aria-hidden />
                </button>
                <button type="button" className="icon-button" onClick={() => setList((l) => l.filter((k) => k !== key))} aria-label={`${def.label} ausblenden`}>
                  <EyeOff aria-hidden />
                </button>
              </span>
            </li>
          );
        })}
        {list.length === 0 && <li className="small muted">Alle Kacheln sind ausgeblendet.</li>}
      </ul>

      {hidden.length > 0 && (
        <>
          <h3 className="block-title">Ausgeblendet</h3>
          <ul className="editor-list">
            {hidden.map((def) => (
              <li key={def.key} className="editor-row">
                <span className="row-main">
                  <span className="row-title">{def.label}</span>
                  <span className="row-meta">{def.hint}</span>
                </span>
                <button type="button" className="icon-button" onClick={() => setList((l) => [...l, def.key])} aria-label={`${def.label} einblenden`}>
                  <Eye aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <button className="button button-area" type="submit">
        Anordnung speichern
      </button>
    </form>
  );
}
