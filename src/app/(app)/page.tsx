import { CalendarDays, FileClock, ListTodo, Scale } from "lucide-react";
import Link from "next/link";
import { EventRow } from "@/components/events";
import { dayPhase, EmptyState, SkyScene } from "@/components/illustrations";
import { fmt, TodayCard } from "@/components/nutrition";
import { CardHead } from "@/components/page-head";
import { ShoppingWidget } from "@/components/shopping";
import { TaskRow } from "@/components/tasks";
import { FitnessCard, MoneyCard } from "@/components/today-extras";
import { requireUser } from "@/lib/auth";
import { expiringFiles } from "@/lib/knowledge";
import { todayCard } from "@/lib/nutrition";
import { listGoals, todayOverview } from "@/lib/services";
import { latestList } from "@/lib/shopping";

function greeting(hour: number) {
  if (hour < 5) return "Gute Nacht";
  if (hour < 11) return "Guten Morgen";
  if (hour < 18) return "Hallo";
  return "Guten Abend";
}

const fmtDate = (d: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(d));

export default async function TodayPage() {
  const user = await requireUser();
  const [today, card, list, goals, expiring] = await Promise.all([todayOverview(), todayCard(), latestList(), listGoals("active"), expiringFiles(30)]);
  const tasks = [...today.overdue, ...today.dueToday];
  const now = new Date();
  const tz = "Europe/Berlin";
  const hour = Number(new Intl.DateTimeFormat("de-DE", { hour: "numeric", hour12: false, timeZone: tz }).format(now));
  const date = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: tz }).format(now);
  const name = user.username.charAt(0).toUpperCase() + user.username.slice(1);
  const phase = dayPhase(hour);
  const w = card.weight;

  return (
    <>
      <section className={`hero hero-${phase}`}>
        <div>
          <h1 className="page-title">
            {greeting(hour)}, {name}
          </h1>
          <p className="page-sub">{date}</p>
        </div>
        <SkyScene phase={phase} />
      </section>

      <div className="grid dash">
        <div className="span-8">
          <TodayCard card={card} />
        </div>
        <div className="span-4">
          <ShoppingWidget list={list} />
        </div>

        <div className="span-4 stack-lg">
          <section className="card">
            <CardHead area="cal" Icon={CalendarDays} title="Termine heute">
              <Link href="/kalender">Kalender →</Link>
            </CardHead>
            {today.events.length ? (
              <ul className="list">
                {today.events.map((e) => (
                  <EventRow key={e.id} event={e} />
                ))}
              </ul>
            ) : (
              <EmptyState kind="cal" title="Keine Termine heute" />
            )}
          </section>
          <FitnessCard />
        </div>

        <div className="span-4 stack-lg">
          <section className="card area-tasks">
            <CardHead area="tasks" Icon={ListTodo} title="Fällige Aufgaben">
              <Link href="/aufgaben">Alle →</Link>
            </CardHead>
            {tasks.length ? (
              <ul className="list">
                {tasks.map((t) => (
                  <TaskRow key={t.id} task={t} />
                ))}
              </ul>
            ) : (
              <EmptyState kind="done" title="Nichts fällig">
                <Link href="/aufgaben">Alle Aufgaben ansehen</Link>
              </EmptyState>
            )}
          </section>
          <MoneyCard />
        </div>

        <div className="span-4 stack-lg">
          <section className="card">
            <CardHead area="food" Icon={Scale} title="Gewicht">
              <Link href="/essen#gewicht">Verlauf →</Link>
            </CardHead>
            <div className="macro-head">
              <span>
                <strong style={{ fontSize: 22 }}>{w.latest ? `${fmt(w.latest.kg)} kg` : "–"}</strong>
              </span>
              <span className="muted small">Ziel {fmt(w.goalKg)} kg</span>
            </div>
            <div className="bar">
              <div className="bar-fill bar-protein" style={{ width: `${w.progressPct}%` }} />
            </div>
            <p className="muted small" style={{ marginTop: 6 }}>
              {w.latest ? `${w.progressPct} % geschafft${w.pace != null ? ` · Tempo ${w.pace > 0 ? "+" : ""}${fmt(w.pace)} kg/Monat` : ""}` : "Noch kein Gewicht eingetragen."}
            </p>
          </section>

          <section className="card">
            <CardHead area="goals" title="Goals">
              <Link href="/goals">Alle →</Link>
            </CardHead>
            {goals.length ? (
              <ul className="list">
                {goals.slice(0, 4).map((g) => (
                  <li key={g.id} className="row row-compact goal">
                    <span className="goal-dot" />
                    <span className="row-main">
                      <span className="row-title">{g.title}</span>
                      {g.targetDate && <span className="row-meta">bis {fmtDate(g.targetDate)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState kind="goals" title="Noch keine Ziele">
                <Link href="/goals">Ziel anlegen</Link>
              </EmptyState>
            )}
          </section>

          {expiring.length > 0 && (
            <section className="card">
              <CardHead area="know" Icon={FileClock} title="Läuft bald ab" />
              <ul className="list">
                {expiring.map((f) => (
                  <li key={f.id} className="row row-compact">
                    <Link href={`/wissen/datei/${f.id}`} className="row-main">
                      <span className="row-title">{f.name}</span>
                      <span className="row-meta">{fmtDate(f.expiresAt!)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
