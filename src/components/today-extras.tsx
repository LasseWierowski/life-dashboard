// Die Zahlenleiste der Heute-Seite: fünf Werte ohne Kasten, jeder verlinkt auf seinen Bereich.
import Link from "next/link";
import * as fin from "@/lib/finance";
import * as fit from "@/lib/fitness";
import { tripOverview } from "@/lib/money";
import type { todayCard } from "@/lib/nutrition";
import { berlinParts } from "@/lib/time";

const eur = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toLocaleString("de-DE", { maximumFractionDigits: 0 }) + " €";
const nf = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });

type Weight = Awaited<ReturnType<typeof todayCard>>["weight"];

function Fig({ label, value, sub, href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href: string }) {
  return (
    <div className="fig">
      <dt>
        <Link href={href}>{label}</Link>
      </dt>
      <dd>{value}</dd>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export async function TodayFigures({ weight, shopping }: { weight: Weight; shopping: { id: number; name: string; open: number } | null }) {
  const [overview, trips, next, stats, habits] = await Promise.all([fin.monthOverview(), tripOverview(), fit.nextWorkoutType(), fit.trainingStats(7), fit.habitsToday()]);

  const p = berlinParts(new Date());
  const daysLeft = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate() - p.day + 1;
  const variable = overview.budgets.filter((b) => b.kind === "expense" && b.mode === "percent" && b.name !== "Bargeld");
  const free = variable.reduce((s, b) => s + Math.max(0, b.monthly - b.actual), 0);
  const over = variable.filter((b) => b.actual > b.monthly);
  const trip = trips.upcoming[0];
  const habit = habits.find((h) => h.unit) ?? habits[0];

  return (
    <dl className="figs">
      <Fig
        label="Gewicht"
        href="/essen#gewicht"
        value={weight.latest ? `${nf.format(weight.latest.kg)} kg` : "–"}
        sub={
          weight.latest ? (
            <>
              {weight.pace != null ? `${weight.pace > 0 ? "+" : ""}${nf.format(weight.pace)} kg/Monat · ` : ""}
              <span className="plan">Ziel {nf.format(weight.goalKg)}</span>
            </>
          ) : (
            "noch nichts eingetragen"
          )
        }
      />
      <Fig
        label="Frei diesen Monat"
        href="/finanzen"
        value={eur(free)}
        sub={over.length ? <span className="neg">über Budget: {over.map((b) => b.name).join(", ")}</span> : `${eur(free / Math.max(1, daysLeft))} pro Tag für ${daysLeft} Tage`}
      />
      <Fig label="Nächstes Training" href="/training" value={fit.WORKOUT_LABEL[next]} sub={`${stats.thisWeek} ${stats.thisWeek === 1 ? "Einheit" : "Einheiten"} in 7 Tagen`} />
      {habit ? (
        <Fig
          label={habit.name}
          href="/gewohnheiten"
          value={habit.unit ? `${nf.format(habit.value)} ${habit.unit}` : habit.done ? "erledigt" : "offen"}
          sub={habit.unit ? <>von <span className="plan">{nf.format(habit.target)} {habit.unit}</span> heute</> : habit.streak > 1 ? `${habit.streak} Tage in Folge` : "heute"}
        />
      ) : trip ? (
        <Fig label={trip.name} href="/finanzen" value={`${trip.daysUntil} Tage`} sub={trip.covered === false ? <span className="neg">es fehlen {eur(trip.gap ?? 0)}</span> : "gedeckt"} />
      ) : (
        <Fig label="Kontostand" href="/finanzen" value={overview.balance?.amount != null ? eur(overview.balance.amount) : "–"} sub="laut Bank" />
      )}
      <Fig label="Einkauf offen" href={shopping ? `/einkauf/${shopping.id}` : "/einkauf"} value={shopping ? String(shopping.open) : "–"} sub={shopping ? shopping.name : "keine Liste"} />
    </dl>
  );
}
