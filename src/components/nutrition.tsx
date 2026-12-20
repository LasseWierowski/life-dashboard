import { Plus } from "lucide-react";
import Link from "next/link";
import { logSuggestionAction } from "@/app/(app)/essen/actions";
import type { Macros, todayCard, weightHistory } from "@/lib/nutrition";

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
        style={{ ["--c" as string]: c }}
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

/** Die dunkle Box der Heute-Seite: was bis zum Ziel fehlt, daneben drei Vorschläge zum Loggen. */
export function TodayCard({ card }: { card: Card }) {
  const { remaining, totals } = card.day;
  const done = remaining.kcal === 0 && remaining.protein === 0;
  return (
    <section className="lead">
      <div className="lead-head">
        <span>Heute noch</span>
        <Link href="/essen">Essen</Link>
      </div>

      <div>
        {done ? (
          <div className="lead-figure">
            <span className="lead-num">Ziel erreicht</span>
          </div>
        ) : (
          <>
            <div className="lead-figure">
              <span className="lead-num">{fmt(remaining.kcal)}</span>
              <span className="lead-unit">kcal</span>
            </div>
            <div className="lead-figure">
              <span className="lead-num">{fmt(Math.round(remaining.protein))}</span>
              <span className="lead-unit">g Protein</span>
            </div>
          </>
        )}
        {totals.kcal > 0 && (
          <div className="lead-eaten">
            <span>Gegessen</span>
            <b>{fmt(totals.kcal)} kcal</b>
            <b>{fmt(Math.round(totals.protein))} g Protein</b>
          </div>
        )}
      </div>

      {card.suggestions.length > 0 ? (
        <ul className="lead-rows">
          {card.suggestions.map((s) => (
            <li key={`${s.kind}-${s.id}`}>
              <form action={logSuggestionAction} className="lead-row">
                <input type="hidden" name="kind" value={s.kind} />
                <input type="hidden" name="id" value={s.id} />
                <span className="lead-name">{s.label}</span>
                <span className="lead-val amount">{s.amount}</span>
                <span className="lead-val kcal">{fmt(s.kcal)} kcal</span>
                <span className="lead-val prot">{fmt(Math.round(s.protein))} g P</span>
                <button className="lead-add" type="submit" aria-label={`${s.label} loggen`}>
                  <Plus aria-hidden />
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="lead-empty">Keine Vorschläge mehr für heute.</p>
      )}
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

/** Die eine Kurve der Heute-Seite: gemessenes Gewicht gegen den Plan. */
export function WeightPlanChart({ history }: { history: History }) {
  const pts = history.entries;
  if (pts.length < 2) return null;
  const X0 = 10;
  const X1 = 710;
  const Y0 = 28;
  const Y1 = 240;
  const all = pts.flatMap((p) => [p.kg, p.planned]);
  const lo = Math.floor(Math.min(...all) * 2) / 2 - 0.5;
  const hi = Math.ceil(Math.max(...all) * 2) / 2 + 0.5;
  const t0 = Date.parse(pts[0].date);
  const t1 = Date.parse(pts.at(-1)!.date);
  const x = (d: string) => X0 + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (X1 - X0);
  const y = (kg: number) => Y1 - ((kg - lo) / (hi - lo)) * (Y1 - Y0);
  const line = (key: "kg" | "planned") => pts.map((p) => `${x(p.date).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");
  const ticks: number[] = [];
  for (let v = Math.ceil(lo); v <= hi; v++) ticks.push(v);
  const months = pts
    .map((p) => p.date.slice(0, 7))
    .filter((m, i, a) => a.indexOf(m) === i)
    .slice(1)
    .map((m) => ({ m, at: x(pts.find((p) => p.date.startsWith(m))!.date) }));
  const fmtMonth = (m: string) => new Intl.DateTimeFormat("de-DE", { month: "short", timeZone: "UTC" }).format(new Date(`${m}-01`));
  const fmtDay = (d: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(d));

  return (
    <svg className="chart" viewBox="0 0 720 268" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Gewichtsverlauf gegen Plan">
      {ticks.map((v) => (
        <g key={v}>
          <line className="chart-grid" x1={X0} y1={y(v)} x2={X1} y2={y(v)} />
          <text className="chart-label" x={X0} y={y(v) - 5.7}>
            {fmt(v)}
          </text>
        </g>
      ))}
      <polyline className="chart-plan" points={line("planned")} />
      <polyline className="chart-line" points={line("kg")} />
      <circle className="chart-dot" cx={X1} cy={y(pts.at(-1)!.kg)} r={4} />
      <text className="chart-label" x={X0} y={262}>
        {fmtDay(pts[0].date)}
      </text>
      {months.map(({ m, at }) => (
        <text key={m} className="chart-label" x={at} y={262} textAnchor="middle">
          {fmtMonth(m)}
        </text>
      ))}
      <text className="chart-label" x={X1} y={262} textAnchor="end">
        heute
      </text>
    </svg>
  );
}
