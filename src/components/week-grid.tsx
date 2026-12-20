"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { moveEventAction } from "@/app/(app)/kalender/actions";

export type GridDay = { key: string; weekday: string; dayNum: number; today: boolean; allDay: { id: number; title: string }[] };
export type GridEvent = { id: number; title: string; day: string; startMin: number; endMin: number; train: boolean };

type Props = { days: GridDay[]; events: GridEvent[]; firstHour: number; lastHour: number; hourPx: number; nowMin: number | null; todayKey: string };

type Drag = { id: number; mode: "move" | "resize"; grabMin: number; moved: boolean };
type Pos = { day: string; startMin: number; endMin: number };

const SNAP = 15;
const snap = (min: number) => Math.round(min / SNAP) * SNAP;
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Termine überschneidungsfrei in Spalten legen. */
function lanesOf(evs: GridEvent[]) {
  const ends: number[] = [];
  const placed = evs
    .slice()
    .sort((a, b) => a.startMin - b.startMin)
    .map((e) => {
      let lane = ends.findIndex((end) => end <= e.startMin);
      if (lane < 0) lane = ends.push(0) - 1;
      ends[lane] = e.endMin;
      return { e, lane };
    });
  return placed.map((p) => ({ ...p, lanes: ends.length }));
}

export function WeekGrid({ days, events, firstHour, lastHour, hourPx, nowMin, todayKey }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const gridRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  // Während des Ziehens und bis der Server geantwortet hat gilt die lokale Position.
  const [live, setLive] = useState<Map<number, Pos>>(new Map());
  const [draggingId, setDraggingId] = useState<number | null>(null);

  const dayTop = firstHour * 60;
  const dayBottom = lastHour * 60;
  const posOf = (e: GridEvent): Pos => live.get(e.id) ?? { day: e.day, startMin: e.startMin, endMin: e.endMin };

  /**
   * Spalte und Minute unter dem Zeiger. Zeigt er neben das Raster, bleibt der Tag offen
   * und nur die Uhrzeit zählt — alle Spalten liegen senkrecht gleich.
   */
  const pointAt = (x: number, y: number) => {
    const col = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>("[data-day]");
    const box = col ?? gridRef.current?.querySelector<HTMLElement>("[data-day]");
    if (!box) return null;
    const r = box.getBoundingClientRect();
    return { day: col?.dataset.day ?? null, min: ((y - r.top) / hourPx) * 60 + dayTop };
  };

  const onDown = (e: React.PointerEvent, ev: GridEvent, mode: Drag["mode"]) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const p = posOf(ev);
    const at = pointAt(e.clientX, e.clientY);
    drag.current = { id: ev.id, mode, grabMin: at ? at.min - p.startMin : 0, moved: false };
    setDraggingId(ev.id);
    setLive((m) => new Map(m).set(ev.id, p));
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const at = pointAt(e.clientX, e.clientY);
    if (!at) return;
    d.moved = true;
    setLive((m) => {
      const cur = m.get(d.id);
      if (!cur) return m;
      const length = cur.endMin - cur.startMin;
      let next: Pos;
      if (d.mode === "move") {
        const start = Math.min(dayBottom - length, Math.max(dayTop, snap(at.min - d.grabMin)));
        next = { day: at.day ?? cur.day, startMin: start, endMin: start + length };
      } else {
        next = { ...cur, endMin: Math.min(dayBottom, Math.max(cur.startMin + SNAP, snap(at.min))) };
      }
      return new Map(m).set(d.id, next);
    });
  };

  /** Beim Loslassen speichern. Verglichen wird gegen den Stand vom Server, nicht gegen die Vorschau. */
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setDraggingId(null);
    if (!d) return;
    const clear = () =>
      setLive((m) => {
        const n = new Map(m);
        n.delete(d.id);
        return n;
      });
    if (!d.moved) {
      clear();
      router.push(`/kalender/${d.id}`);
      return;
    }
    const next = live.get(d.id);
    const src = events.find((x) => x.id === d.id);
    if (!next || !src || (next.day === src.day && next.startMin === src.startMin && next.endMin === src.endMin)) {
      clear();
      return;
    }
    startTransition(async () => {
      await moveEventAction(d.id, next.day, next.startMin, next.endMin);
      clear();
    });
  };

  const height = (lastHour - firstHour) * hourPx;

  return (
    <div
      ref={gridRef}
      className={days.length === 1 ? "week week-one section" : "week mobile-hidden section"}
      style={{ ["--hour" as string]: `${hourPx}px`, ["--cols" as string]: days.length }}
    >
      <div className="week-corner" />
      {days.map((d) => (
        <div key={d.key} className={`week-head${d.today ? " today" : ""}`}>
          {d.weekday}
          <strong>{d.dayNum}</strong>
        </div>
      ))}

      <div className="week-corner">ganzt.</div>
      {days.map((d) => (
        <div key={d.key} className="week-allday">
          {d.allDay.map((e) => (
            <a key={e.id} href={`/kalender/${e.id}`} className="week-chip">
              {e.title}
            </a>
          ))}
        </div>
      ))}

      <div className="week-times" style={{ height }}>
        {Array.from({ length: lastHour - firstHour }, (_, i) => (
          <span key={i} className="week-time" style={{ top: i * hourPx }}>
            {i === 0 ? "" : `${firstHour + i}:00`}
          </span>
        ))}
      </div>

      {days.map((d) => {
        const here = events.filter((e) => posOf(e).day === d.key);
        return (
          <div key={d.key} data-day={d.key} className={`week-col${d.today ? " today" : ""}`} style={{ height }}>
            {lanesOf(here.map((e) => ({ ...e, ...posOf(e) }))).map(({ e, lane, lanes }) => {
              const dragging = draggingId === e.id;
              return (
                <div
                  key={e.id}
                  role="button"
                  tabIndex={0}
                  className={`week-ev${e.train ? " week-ev-train" : ""}${dragging ? " dragging" : ""}`}
                  style={{
                    top: ((e.startMin - firstHour * 60) / 60) * hourPx + 1,
                    height: Math.max(22, ((e.endMin - e.startMin) / 60) * hourPx - 2),
                    left: `calc(${(lane / lanes) * 100}% + 3px)`,
                    width: `calc(${100 / lanes}% - 6px)`,
                  }}
                  onPointerDown={(p) => onDown(p, e, "move")}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                  onKeyDown={(k) => {
                    if (k.key === "Enter" || k.key === " ") router.push(`/kalender/${e.id}`);
                  }}
                >
                  <span className="week-ev-time">
                    {hhmm(e.startMin)}–{hhmm(e.endMin)}
                  </span>
                  {e.title}
                  <span
                    className="week-ev-grip"
                    aria-hidden
                    onPointerDown={(p) => onDown(p, e, "resize")}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerCancel={onUp}
                  />
                </div>
              );
            })}
            {d.key === todayKey && nowMin != null && nowMin >= firstHour * 60 && (
              <div className="week-now" style={{ top: ((nowMin - firstHour * 60) / 60) * hourPx }} />
            )}
          </div>
        );
      })}
    </div>
  );
}
