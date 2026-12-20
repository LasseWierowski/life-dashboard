// Die Kacheln der Heute-Seite. Jede holt ihre eigenen Daten, ausgeblendete kosten also nichts.
import { ChevronRight, Minus, Plus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { logSuggestionAction } from "@/app/(app)/essen/actions";
import { habitStepAction } from "@/app/(app)/gewohnheiten/actions";
import { EventRow } from "@/components/events";
import { EmptyState } from "@/components/illustrations";
import { WeightPlanChart } from "@/components/nutrition";
import { TaskRow } from "@/components/tasks";
import * as fin from "@/lib/finance";
import * as fit from "@/lib/fitness";
import type { Macros } from "@/lib/nutrition";
import { todayCard, weightHistory } from "@/lib/nutrition";
import { listGoals, todayOverview } from "@/lib/services";
import { latestList } from "@/lib/shopping";
import { berlinParts } from "@/lib/time";
import type { WidgetDef } from "@/lib/widgets";

const nf = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
const fmt = (n: number) => nf.format(n);
const eur = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toLocaleString("de-DE", { maximumFractionDigits: 0 }) + " €";
const fmtDate = (d: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d));

/**
 * Der Rahmen jeder Kachel. Der Pfeil in der Kopfzeile liegt unsichtbar über der
 * ganzen Kachel, deshalb ist sie überall anklickbar — Knöpfe darin liegen darüber.
 */
export function Widget({ def, index, children }: { def: WidgetDef; index: number; children: ReactNode }) {
  return (
    <section className={`widget${def.wide ? " widget-wide" : ""}`} style={{ ["--i" as string]: index }}>
      <div className="widget-head">
        <h2 className="widget-title">{def.label}</h2>
        <Link className="widget-link" href={def.href} aria-label={`${def.label} öffnen`}>
          <ChevronRight aria-hidden />
        </Link>
      </div>
      <div className="widget-body">{children}</div>
    </section>
  );
}

const RINGS: { key: keyof Macros; label: string; short: string }[] = [
  { key: "kcal", label: "Kalorien", short: "kcal" },
  { key: "protein", label: "Protein", short: "P" },
  { key: "carbs", label: "Kohlenhydrate", short: "K" },
  { key: "fat", label: "Fett", short: "F" },
];

/** Vier Ringe ineinander: außen die Kalorien, innen Protein, Kohlenhydrate, Fett. */
export function MacroRings({ totals, target }: { totals: Macros; target: Macros }) {
  const radii = [52, 40, 28, 16];
  return (
    <div className="rings">
      <svg viewBox="0 0 120 120" className="rings-svg" role="img" aria-label={`${fmt(totals.kcal)} von ${fmt(target.kcal)} kcal`}>
        {RINGS.map((r, i) => {
          const rad = radii[i];
          const c = 2 * Math.PI * rad;
          const share = target[r.key] > 0 ? Math.min(1, totals[r.key] / target[r.key]) : 0;
          const over = target[r.key] > 0 && totals[r.key] > target[r.key] * 1.05;
          return (
            <g key={r.key}>
              <circle cx="60" cy="60" r={rad} className="rings-track" />
              <circle
                cx="60"
                cy="60"
                r={rad}
                className={`rings-value rings-${r.key}${over ? " over" : ""}`}
                strokeDasharray={`${share * c} ${c}`}
                style={{ ["--c" as string]: c }}
                transform="rotate(-90 60 60)"
              />
            </g>
          );
        })}
      </svg>
      <dl className="rings-key">
        {RINGS.map((r) => (
          <div key={r.key} className={`rings-item rings-${r.key}`}>
            <dt>
              <i aria-hidden />
              {r.label}
            </dt>
            <dd className="num">
              {fmt(Math.round(totals[r.key]))} <span className="muted">/ {fmt(Math.round(target[r.key]))}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

async function FoodWidget() {
  const card = await todayCard();
  const { totals, target, remaining } = card.day;
  const done = remaining.kcal === 0 && remaining.protein === 0;
  return (
    <>
      <MacroRings totals={totals} target={target} />
      <p className="widget-lead">
        {done ? "Ziel erreicht." : <>Noch <b>{fmt(remaining.kcal)} kcal</b> und <b>{fmt(Math.round(remaining.protein))} g Protein</b>.</>}
      </p>
      {card.suggestions.length > 0 && (
        <ul className="widget-rows">
          {card.suggestions.slice(0, 3).map((s) => (
            <li key={`${s.kind}-${s.id}`}>
              <form action={logSuggestionAction} className="widget-row">
                <input type="hidden" name="kind" value={s.kind} />
                <input type="hidden" name="id" value={s.id} />
                <span className="row-main">
                  <span className="row-title">{s.label}</span>
                  <span className="row-meta">
                    {s.amount} · {fmt(s.kcal)} kcal · {fmt(Math.round(s.protein))} g P
                  </span>
                </span>
                <button className="icon-button over" type="submit" aria-label={`${s.label} eintragen`}>
                  <Plus aria-hidden />
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

async function HabitsWidget() {
  const habits = await fit.habitsToday();
  if (!habits.length) {
    return (
      <EmptyState kind="done" title="Keine Gewohnheiten angelegt">
        <Link href="/gewohnheiten">Eine anlegen</Link>
      </EmptyState>
    );
  }
  return (
    <ul className="widget-rows">
      {habits.map((h) => (
        <li key={h.id}>
          <div className={`widget-row habit${h.done ? " done" : ""}`}>
            <span className="row-main">
              <span className="row-title">{h.name}</span>
              <span className="row-meta">
                {h.unit ? `${fmt(h.value)} von ${fmt(h.target)} ${h.unit}` : h.done ? "erledigt" : "offen"}
                {h.streak > 1 && <span>{h.streak} Tage in Folge</span>}
              </span>
            </span>
            <span className="habit-week" aria-hidden>
              {h.week.map((d) => (
                <i key={d.day} className={d.met ? "on" : undefined} />
              ))}
            </span>
            <span className="habit-steps">
              <form action={habitStepAction}>
                <input type="hidden" name="id" value={h.id} />
                <input type="hidden" name="dir" value="-1" />
                <button className="icon-button over" type="submit" disabled={h.value <= 0} aria-label={`${h.name} zurück`}>
                  <Minus aria-hidden />
                </button>
              </form>
              <form action={habitStepAction}>
                <input type="hidden" name="id" value={h.id} />
                <button className="icon-button over" type="submit" aria-label={`${h.name} abhaken`}>
                  <Plus aria-hidden />
                </button>
              </form>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

async function EventsWidget() {
  const { events } = await todayOverview();
  if (!events.length) return <EmptyState kind="cal" title="Keine Termine heute" />;
  return (
    <ul className="rows">
      {events.map((e) => (
        <EventRow key={e.id} event={e} />
      ))}
    </ul>
  );
}

async function TasksWidget() {
  const today = await todayOverview();
  const tasks = [...today.overdue, ...today.dueToday];
  if (!tasks.length) return <EmptyState kind="done" title="Nichts fällig" />;
  return (
    <ul className="rows">
      {tasks.slice(0, 6).map((t) => (
        <TaskRow key={t.id} task={t} />
      ))}
    </ul>
  );
}

async function WeightWidget() {
  const history = await weightHistory(180);
  if (!history.latest) {
    return (
      <EmptyState kind="food" title="Noch kein Gewicht eingetragen">
        <Link href="/essen#gewicht">Jetzt wiegen</Link>
      </EmptyState>
    );
  }
  const delta = history.deltaToPlan;
  return (
    <>
      <div className="figure-row">
        <span className="figure-big">{fmt(history.latest.kg)} kg</span>
        <span className="small muted">
          {delta != null && delta !== 0 ? `${fmt(Math.abs(delta))} kg ${delta < 0 ? "hinter" : "vor"} dem Plan` : "genau im Plan"}
        </span>
      </div>
      <WeightPlanChart history={history} />
      <div className="chart-legend">
        <span>
          <i />
          Gemessen
        </span>
        <span className="plan">
          <i />
          Plan {history.plan.rateKgPerMonth > 0 ? "+" : ""}
          {fmt(history.plan.rateKgPerMonth)} kg/Monat
        </span>
      </div>
    </>
  );
}

async function TrainingWidget() {
  const [next, stats] = await Promise.all([fit.nextWorkoutType(), fit.trainingStats(7)]);
  return (
    <div className="figure-row">
      <span className="figure-word">{fit.WORKOUT_LABEL[next]}</span>
      <span className="small muted">
        {stats.thisWeek} {stats.thisWeek === 1 ? "Einheit" : "Einheiten"} in 7 Tagen
      </span>
    </div>
  );
}

async function MoneyWidget() {
  const overview = await fin.monthOverview();
  const p = berlinParts(new Date());
  const daysLeft = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate() - p.day + 1;
  const variable = overview.budgets.filter((b) => b.kind === "expense" && b.mode === "percent" && b.name !== "Bargeld");
  const free = variable.reduce((s, b) => s + Math.max(0, b.monthly - b.actual), 0);
  const over = variable.filter((b) => b.actual > b.monthly);
  return (
    <div className="figure-row">
      <span className="figure-big">{eur(free)}</span>
      <span className="small muted">
        {over.length ? <span className="neg">über Budget: {over.map((b) => b.name).join(", ")}</span> : `${eur(free / Math.max(1, daysLeft))} am Tag für ${daysLeft} Tage`}
      </span>
    </div>
  );
}

async function ShoppingWidget() {
  const list = await latestList();
  if (!list) return <EmptyState kind="shop" title="Keine Liste" />;
  const open = list.items.filter((i) => !i.checked);
  return (
    <>
      <div className="figure-row">
        <span className="figure-big">{open.length}</span>
        <span className="small muted">{list.name}</span>
      </div>
      {open.length > 0 && <p className="small muted">{open.slice(0, 4).map((i) => i.name).join(", ")}</p>}
    </>
  );
}

async function GoalsWidget() {
  const goals = await listGoals("active");
  if (!goals.length) {
    return (
      <EmptyState kind="goals" title="Noch keine Ziele">
        <Link href="/goals">Ziel anlegen</Link>
      </EmptyState>
    );
  }
  return (
    <ul className="rows">
      {goals.slice(0, 4).map((g) => (
        <li key={g.id} className="row">
          <span className="row-main">
            <span className="row-title">{g.title}</span>
            <span className="row-meta">
              {g.targetDate && <span>bis {fmtDate(g.targetDate)}</span>}
              {g.description && <span>{g.description}</span>}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const BODIES: Record<string, () => Promise<ReactNode>> = {
  food: FoodWidget,
  habits: HabitsWidget,
  events: EventsWidget,
  tasks: TasksWidget,
  weight: WeightWidget,
  training: TrainingWidget,
  money: MoneyWidget,
  shopping: ShoppingWidget,
  goals: GoalsWidget,
};

export async function WidgetBody({ kind }: { kind: string }) {
  const Body = BODIES[kind];
  return Body ? await Body() : null;
}
