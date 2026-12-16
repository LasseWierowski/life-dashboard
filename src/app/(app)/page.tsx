import { FileClock } from "lucide-react";
import Link from "next/link";
import { EventRow } from "@/components/events";
import { EmptyState } from "@/components/illustrations";
import { TodayCard, WeightPlanChart } from "@/components/nutrition";
import { TaskRow } from "@/components/tasks";
import { TodayFigures } from "@/components/today-extras";
import { requireUser } from "@/lib/auth";
import { expiringFiles } from "@/lib/knowledge";
import { todayCard, weightHistory } from "@/lib/nutrition";
import { listGoals, todayOverview } from "@/lib/services";
import { latestList } from "@/lib/shopping";

const nf = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
const fmtDate = (d: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d));

export default async function TodayPage() {
  await requireUser();
  const [today, card, list, goals, expiring, history] = await Promise.all([
    todayOverview(),
    todayCard(),
    latestList(),
    listGoals("active"),
    expiringFiles(30),
    weightHistory(180),
  ]);
  const tasks = [...today.overdue, ...today.dueToday];
  const date = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Berlin" }).format(new Date());
  const shopping = list ? { id: list.id, name: list.name, open: list.items.filter((i) => !i.checked).length } : null;

  return (
    <>
      <header className="page-head">
        <h1 className="page-title">{date}</h1>
      </header>

      <TodayCard card={card} />

      <div className="grid cols-2" style={{ margin: "36px 0" }}>
        <section>
          <div className="block-head">
            <h2 className="block-title">Termine</h2>
            <Link className="block-link" href="/kalender">
              Kalender
            </Link>
          </div>
          {today.events.length ? (
            <ul className="rows">
              {today.events.map((e) => (
                <EventRow key={e.id} event={e} />
              ))}
            </ul>
          ) : (
            <EmptyState kind="cal" title="Keine Termine heute" />
          )}
        </section>

        <section>
          <div className="block-head">
            <h2 className="block-title">Fällig</h2>
            <Link className="block-link" href="/aufgaben">
              Alle Aufgaben
            </Link>
          </div>
          {tasks.length ? (
            <ul className="rows">
              {tasks.map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
            </ul>
          ) : (
            <EmptyState kind="done" title="Nichts fällig" />
          )}
        </section>
      </div>

      <TodayFigures weight={card.weight} shopping={shopping} />

      <div className="grid cols-8-4" style={{ marginTop: 36 }}>
        <section className="card">
          <div className="block-head">
            <h2 className="block-title">Gewicht gegen Plan</h2>
            <Link className="block-link" href="/essen#gewicht">
              Verlauf
            </Link>
          </div>
          {card.weight.latest ? (
            <>
              <div className="figure-row">
                <span className="figure-big">{nf.format(card.weight.latest.kg)} kg</span>
                <span className="small muted">
                  {card.weight.deltaToPlan != null && card.weight.deltaToPlan !== 0
                    ? `${nf.format(Math.abs(card.weight.deltaToPlan))} kg ${card.weight.deltaToPlan < 0 ? "hinter" : "vor"} dem Plan`
                    : "genau im Plan"}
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
                  {nf.format(history.plan.rateKgPerMonth)} kg/Monat
                </span>
              </div>
            </>
          ) : (
            <EmptyState kind="food" title="Noch kein Gewicht eingetragen">
              <Link href="/essen#gewicht">Jetzt wiegen</Link>
            </EmptyState>
          )}
        </section>

        <section>
          <div className="block-head">
            <h2 className="block-title">Ziele</h2>
            <Link className="block-link" href="/goals">
              Alle
            </Link>
          </div>
          {goals.length ? (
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
          ) : (
            <EmptyState kind="goals" title="Noch keine Ziele">
              <Link href="/goals">Ziel anlegen</Link>
            </EmptyState>
          )}
          {expiring.map((f) => (
            <p className="notice" key={f.id}>
              <FileClock aria-hidden />
              <Link href={`/wissen/datei/${f.id}`}>
                {f.name} läuft am {fmtDate(f.expiresAt!)} ab
              </Link>
            </p>
          ))}
        </section>
      </div>
    </>
  );
}
