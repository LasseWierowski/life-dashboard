import { Dumbbell, Flame, ListTodo, Plus, Scale, Zap } from "lucide-react";
import Link from "next/link";
import { logSuggestionAction } from "@/app/(app)/essen/actions";
import type { Macros, todayCard, weightHistory } from "@/lib/nutrition";
import { fmtTime } from "@/lib/time";

const nf = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
export const fmt = (n: number) => nf.format(n);
const g = (n: number) => `${nf.format(Math.round(n))} g`;

export function KcalRing({ eaten, target }: { eaten: number; target: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const share = target > 0 ? Math.min(1, eaten / target) : 0;
  const over = eaten > target;
  return (
    <svg viewBox="0 0 120 120" className="ring" role="img" aria-label={`${fmt(eaten)} von ${fmt(target)} kcal`}>
      <circle cx="60" cy="60" r={r} className="ring-track" />
      <circle
        cx="60"
        cy="60"
        r={r}
        className={over ? "ring-value over" : "ring-value"}
        strokeDasharray={`${share * c} ${c}`}
        transform="rotate(-90 60 60)"
      />
      <text x="60" y="58" textAnchor="middle" className="ring-num">
        {fmt(Math.round(eaten))}
      </text>
      <text x="60" y="76" textAnchor="middle" className="ring-sub">
        von {fmt(target)} kcal
      </text>
    </svg>
  );
}

const MACROS: { key: keyof Omit<Macros, "kcal">; label: string }[] = [
  { key: "protein", label: "Protein" },
  { key: "carbs", label: "Kohlenhydrate" },
  { key: "fat", label: "Fett" },
];

export function MacroBars({ totals, target }: { totals: Macros; target: Macros }) {
  return (
    <div className="macros">
      {MACROS.map((m) => {
        const share = target[m.key] > 0 ? Math.min(1, totals[m.key] / target[m.key]) : 0;
        return (
          <div key={m.key} className="macro">
            <div className="macro-head">
              <span>{m.label}</span>
              <span className="muted">
                {fmt(Math.round(totals[m.key]))} / {g(target[m.key])}
              </span>
            </div>
            <div className="bar">
              <div className={`bar-fill bar-${m.key}`} style={{ width: `${share * 100}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

type Card = Awaited<ReturnType<typeof todayCard>>;

/** „Heute noch“: was bis zum Ziel fehlt, Vorschläge zum direkten Loggen und Tagesstatus. */
export function TodayCard({ card }: { card: Card }) {
  const { remaining, totals } = card.day;
  const done = remaining.kcal === 0 && remaining.protein === 0;
  const w = card.weight;
  return (
    <section className="card card-dark today-card">
      <div className="today-head">
        <span className="today-label">
          <Flame aria-hidden /> Heute noch
        </span>
        <Link href="/essen" className="today-link">
          Essen →
        </Link>
      </div>
      {done ? (
        <div className="today-big">Ziel erreicht</div>
      ) : (
        <div className="today-big">
          {fmt(remaining.kcal)} <span className="today-unit">kcal</span>
          <span className="today-sep">·</span>
          {fmt(Math.round(remaining.protein))} <span className="today-unit">g Protein</span>
        </div>
      )}
      <p className="today-sentence">{card.sentence}</p>

      {card.suggestions.length > 0 && (
        <ul className="today-suggestions">
          {card.suggestions.map((s) => (
            <li key={`${s.kind}-${s.id}`}>
              <form action={logSuggestionAction} className="suggestion">
                <input type="hidden" name="kind" value={s.kind} />
                <input type="hidden" name="id" value={s.id} />
                <span className="suggestion-main">
                  <span>{s.label}</span>
                  <span className="suggestion-meta">
                    {s.amount} · {fmt(s.kcal)} kcal · {fmt(Math.round(s.protein))} g P
                  </span>
                </span>
                <button className="suggestion-add" type="submit" aria-label={`${s.label} loggen`}>
                  <Plus aria-hidden />
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <dl className="today-stats">
        <div>
          <dt><Zap aria-hidden /> Protein-Streak</dt>
          <dd>
            {card.streak} {card.streak === 1 ? "Tag" : "Tage"}
          </dd>
        </div>
        <div>
          <dt><Dumbbell aria-hidden /> Training</dt>
          <dd>{card.training.length ? card.training.map((e) => (e.allDay ? e.title : `${e.title} ${fmtTime(e.startsAt)}`)).join(", ") : "Ruhetag"}</dd>
        </div>
        <div>
          <dt><Scale aria-hidden /> Gewicht</dt>
          <dd>{w.latest ? `${fmt(w.latest.kg)} kg · ${w.progressPct} %` : "–"}</dd>
        </div>
        <div>
          <dt><ListTodo aria-hidden /> Aufgaben</dt>
          <dd>{card.tasks.total ? `${card.tasks.done}/${card.tasks.total} erledigt` : "keine fällig"}</dd>
        </div>
      </dl>
      {totals.kcal > 0 && <p className="today-foot">Gegessen: {fmt(totals.kcal)} kcal · {fmt(Math.round(totals.protein))} g Protein</p>}
    </section>
  );
}

type History = Awaited<ReturnType<typeof weightHistory>>;

/** Gewichtsverlauf (Linie) gegen den Plan (gestrichelt). */
export function WeightChart({ history }: { history: History }) {
  const pts = history.entries;
  if (pts.length < 2) return null;
  const W = 300;
  const H = 90;
  const t0 = Date.parse(pts[0].date);
  const t1 = Date.parse(pts.at(-1)!.date);
  const all = pts.flatMap((p) => [p.kg, p.planned]);
  const lo = Math.min(...all) - 0.5;
  const hi = Math.max(...all) + 0.5;
  const x = (d: string) => ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * W;
  const y = (kg: number) => H - ((kg - lo) / (hi - lo)) * H;
  const line = (key: "kg" | "planned") => pts.map((p) => `${x(p.date).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="weight-chart" preserveAspectRatio="none" role="img" aria-label="Gewichtsverlauf gegen Plan">
      <polyline points={line("planned")} className="weight-plan" />
      <polyline points={line("kg")} className="weight-line" />
    </svg>
  );
}
