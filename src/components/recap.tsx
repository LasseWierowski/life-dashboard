"use client";

import { useCallback, useEffect, useState } from "react";

export type RecapTone = "ink" | "ember" | "teal" | "paper";
export type RecapCard = { kicker: string; title?: string; value?: string; unit?: string; lines: string[]; tone: RecapTone };

/** Rückblick als Kartenstapel: tippen, wischen oder Pfeiltasten. */
export function Recap({ cards }: { cards: RecapCard[] }) {
  const [i, setI] = useState(0);
  const last = cards.length - 1;
  const go = useCallback((d: number) => setI((n) => Math.min(last, Math.max(0, n + d))), [last]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        go(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const [touchX, setTouchX] = useState<number | null>(null);
  const c = cards[i];

  return (
    <div
      className={`recap tone-${c.tone}${c.value ? "" : " middle"}`}
      onTouchStart={(e) => setTouchX(e.changedTouches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX == null) return;
        const dx = e.changedTouches[0].clientX - touchX;
        if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
        setTouchX(null);
      }}
    >
      <div className="recap-bars">
        {cards.map((x, n) => (
          <i key={`${x.kicker}-${n}`} className={n <= i ? "on" : undefined} />
        ))}
      </div>

      <div key={i} className="recap-card">
        <span className="recap-kicker">{c.kicker}</span>
        {c.title && <strong className="recap-title">{c.title}</strong>}
        {c.value && (
          <p className="recap-figure">
            <b className="recap-big">{c.value}</b>
            {c.unit && <span className="recap-unit">{c.unit}</span>}
          </p>
        )}
        {c.lines.map((l) => (
          <p key={l} className="recap-line">
            {l}
          </p>
        ))}
      </div>

      <button type="button" className="recap-zone back" onClick={() => go(-1)} disabled={i === 0} aria-label="Zurück" />
      <button type="button" className="recap-zone fwd" onClick={() => go(1)} disabled={i === last} aria-label="Weiter" />
      <span className="recap-foot">
        {i + 1}/{cards.length}
      </span>
    </div>
  );
}
