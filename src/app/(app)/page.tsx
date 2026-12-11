import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { logout } from "@/app/login/actions";
import { EventRow } from "@/components/events";
import { TodayCard } from "@/components/nutrition";
import { ShoppingWidget } from "@/components/shopping";
import { TaskRow } from "@/components/tasks";
import { todayCard } from "@/lib/nutrition";
import { todayOverview } from "@/lib/services";
import { latestList } from "@/lib/shopping";

function greeting(hour: number) {
  if (hour < 5) return "Gute Nacht";
  if (hour < 11) return "Guten Morgen";
  if (hour < 18) return "Hallo";
  return "Guten Abend";
}

export default async function TodayPage() {
  const user = await requireUser();
  const [today, card, list] = await Promise.all([todayOverview(), todayCard(), latestList()]);
  const tasks = [...today.overdue, ...today.dueToday];
  const now = new Date();
  const tz = "Europe/Berlin";
  const hour = Number(new Intl.DateTimeFormat("de-DE", { hour: "numeric", hour12: false, timeZone: tz }).format(now));
  const date = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: tz }).format(now);
  const name = user.username.charAt(0).toUpperCase() + user.username.slice(1);

  return (
    <>
      <h1 className="page-title">{greeting(hour)}, {name}</h1>
      <p className="page-sub">{date}</p>
      <TodayCard card={card} />
      <section className="section">
        <h2 className="section-title">Termine heute</h2>
        {today.events.length ? (
          <ul className="list card">
            {today.events.map((e) => (
              <EventRow key={e.id} event={e} />
            ))}
          </ul>
        ) : (
          <p className="card muted">Keine Termine heute.</p>
        )}
      </section>
      <section className="section">
        <h2 className="section-title">Fällige Aufgaben</h2>
        {tasks.length ? (
          <ul className="list card">
            {tasks.map((t) => (
              <TaskRow key={t.id} task={t} />
            ))}
          </ul>
        ) : (
          <p className="card muted">
            Nichts fällig. <Link href="/aufgaben">Alle Aufgaben →</Link>
          </p>
        )}
      </section>
      <section className="section">
        <h2 className="section-title">Einkauf</h2>
        <ShoppingWidget list={list} />
      </section>
      <form action={logout} className="mobile-only" style={{ marginTop: 24 }}>
        <button className="button-ghost" type="submit">Abmelden</button>
      </form>
    </>
  );
}
