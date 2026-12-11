import { requireUser } from "@/lib/auth";
import { logout } from "@/app/login/actions";

function greeting(hour: number) {
  if (hour < 5) return "Gute Nacht";
  if (hour < 11) return "Guten Morgen";
  if (hour < 18) return "Hallo";
  return "Guten Abend";
}

export default async function TodayPage() {
  const user = await requireUser();
  const now = new Date();
  const tz = "Europe/Berlin";
  const hour = Number(new Intl.DateTimeFormat("de-DE", { hour: "numeric", hour12: false, timeZone: tz }).format(now));
  const date = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: tz }).format(now);
  const name = user.username.charAt(0).toUpperCase() + user.username.slice(1);

  return (
    <>
      <h1 className="page-title">{greeting(hour)}, {name}</h1>
      <p className="page-sub">{date}</p>
      <div className="card muted">Hier erscheint bald dein Tagesüberblick.</div>
      <form action={logout} className="mobile-only" style={{ marginTop: 24 }}>
        <button className="button-ghost" type="submit">Abmelden</button>
      </form>
    </>
  );
}
