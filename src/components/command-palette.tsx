"use client";

import { BookOpen, CalendarDays, ChefHat, FileText, ListTodo, type LucideIcon, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Hit = { kind: "task" | "event" | "recipe" | "note" | "file"; id: number; title: string; sub?: string; href: string };

const KIND: Record<Hit["kind"], { label: string; Icon: LucideIcon; area: string }> = {
  task: { label: "Aufgaben", Icon: ListTodo, area: "tasks" },
  event: { label: "Termine", Icon: CalendarDays, area: "cal" },
  recipe: { label: "Rezepte", Icon: ChefHat, area: "food" },
  note: { label: "Notizen", Icon: BookOpen, area: "know" },
  file: { label: "Dateien", Icon: FileText, area: "know" },
};

const EVENT = "ld:open-search";
export const openSearch = () => window.dispatchEvent(new Event(EVENT));

export function SearchButton() {
  return (
    <button type="button" className="search-trigger" onClick={openSearch}>
      <Search aria-hidden />
      Suchen
      <kbd>⌘K</kbd>
    </button>
  );
}

/** Globale Suche über Aufgaben, Termine, Rezepte, Notizen und Dateien. Öffnet mit Cmd/Ctrl+K. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [sel, setSel] = useState(0);
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (res.ok) {
          setHits((await res.json()).hits);
          setSel(0);
        }
      } catch {
        // abgebrochen
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  if (!open) return null;
  const shown = q.trim().length < 2 ? [] : hits;
  const close = () => {
    setOpen(false);
    setQ("");
    setHits([]);
  };
  const go = (h: Hit) => {
    close();
    router.push(h.href);
  };

  return (
    <div className="palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="palette" role="dialog" aria-label="Suche">
        <div className="palette-input">
          <Search aria-hidden />
          <input
            ref={input}
            value={q}
            placeholder="Aufgaben, Termine, Rezepte, Notizen, Dateien…"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => Math.min(s + 1, shown.length - 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(s - 1, 0));
              }
              if (e.key === "Enter" && shown[sel]) go(shown[sel]);
            }}
            aria-label="Suchbegriff"
          />
        </div>
        {shown.length > 0 ? (
          <ul className="palette-list" role="listbox">
            {shown.map((h, i) => {
              const k = KIND[h.kind];
              const header = i === 0 || shown[i - 1].kind !== h.kind;
              return (
                <li key={`${h.kind}-${h.id}`}>
                  {header && <div className="palette-group">{k.label}</div>}
                  <div className={`palette-item area-${k.area}`} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => go(h)}>
                    <k.Icon aria-hidden />
                    <span className="palette-item-text">
                      <span>{h.title}</span>
                      {h.sub && <span className="palette-item-sub">{h.sub}</span>}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="palette-empty">{q.trim().length < 2 ? "Mindestens 2 Zeichen eingeben." : loading ? "Suche…" : "Keine Treffer."}</p>
        )}
      </div>
    </div>
  );
}
