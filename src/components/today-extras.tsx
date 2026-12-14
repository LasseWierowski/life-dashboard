// Zusätzliche Karten für die Heute-Seite: Geld und Fitness.
import { Dumbbell, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { habitStepAction } from "@/app/(app)/training/actions";
import { CardHead } from "@/components/page-head";
import * as fin from "@/lib/finance";
import * as fit from "@/lib/fitness";
import { tripOverview } from "@/lib/money";
import { berlinParts } from "@/lib/time";

const eur = (v: number) => (Math.abs(v) < 0.005 ? 0 : v).toLocaleString("de-DE", { maximumFractionDigits: 0 }) + " €";

export async function MoneyCard() {
  const [o, pots, trips] = await Promise.all([fin.monthOverview(), fin.pots(), tripOverview()]);
  const p = berlinParts(new Date());
  const daysLeft = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate() - p.day + 1;
  const variable = o.budgets.filter((b) => b.kind === "expense" && b.mode === "percent" && b.name !== "Bargeld");
  const left = variable.reduce((s, b) => s + Math.max(0, b.monthly - b.actual), 0);
  const over = variable.filter((b) => b.actual > b.monthly);
  const emergency = pots.find((x) => /notgroschen|notfall/i.test(x.name));
  const next = trips.upcoming[0];
  return (
    <section className="card area-money">
      <CardHead area="money" Icon={Wallet} title="Geld diesen Monat">
        <Link href="/finanzen">Finanzen →</Link>
      </CardHead>
      <div className="macro-head">
        <span>
          <strong style={{ fontSize: 22 }}>{eur(left)}</strong> <span className="muted small">frei für {daysLeft} Tage</span>
        </span>
        <span className="muted small">≈ {eur(left / daysLeft)}/Tag</span>
      </div>
      {over.length > 0 && <p className="small fin-bad">Über Budget: {over.map((b) => b.name).join(", ")}</p>}
      {emergency && (
        <>
          <p className="small muted" style={{ marginTop: 10 }}>
            {emergency.name}: {eur(emergency.balance)}
            {emergency.target ? ` von ${eur(emergency.target)}` : ""}
          </p>
          {emergency.target ? (
            <div className="bar">
              <div className="bar-fill bar-saving" style={{ width: `${Math.min(100, (emergency.balance / emergency.target) * 100)}%` }} />
            </div>
          ) : null}
        </>
      )}
      {o.balance?.amount != null && (
        <p className="small muted" style={{ marginTop: 8 }}>
          Kontostand {eur(o.balance.amount)}
        </p>
      )}
      {next && (
        <p className="small muted" style={{ marginTop: 4 }}>
          {next.name} in {next.daysUntil} Tagen{next.covered === false ? `, es fehlen ${eur(next.gap ?? 0)}` : ""}
        </p>
      )}
    </section>
  );
}

export async function FitnessCard() {
  const [next, stats, habits] = await Promise.all([fit.nextWorkoutType(), fit.trainingStats(7), fit.habitsToday()]);
  return (
    <section className="card area-fit">
      <CardHead area="fit" Icon={Dumbbell} title="Fitness">
        <Link href="/training">Training →</Link>
      </CardHead>
      <p className="small muted" style={{ marginBottom: 8 }}>
        Als Nächstes: <b style={{ color: "var(--text)" }}>{fit.WORKOUT_LABEL[next]}</b> · {stats.thisWeek} Trainings in 7 Tagen
      </p>
      {habits.map((h) => (
        <div key={h.id} className="habit-row">
          <span>
            {h.name} <span className="muted small">{fit.fmtHabit(h, h.value)}</span>
          </span>
          <span className="small muted">{h.streak > 1 ? `${h.streak} Tage` : ""}</span>
          <form action={habitStepAction}>
            <input type="hidden" name="id" value={h.id} />
            <input type="hidden" name="dir" value={!h.unit && h.done ? "-1" : "1"} />
            <button className="icon-button" type="submit" aria-label={`${h.name} eintragen`}>
              <Plus aria-hidden />
            </button>
          </form>
          {h.unit && (
            <div className="bar">
              <div className="bar-fill bar-area" style={{ width: `${Math.min(100, (h.value / h.target) * 100)}%` }} />
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
