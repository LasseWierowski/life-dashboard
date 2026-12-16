import Link from "next/link";
import { PageHead } from "@/components/page-head";
import { Recap, type RecapCard, type RecapTone } from "@/components/recap";
import { monthlyReview } from "@/lib/coach";
import { currentMonth, shiftMonth } from "@/lib/finance";

const eur = (v: number) => `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(v)} €`;
const nf = new Intl.NumberFormat("de-DE");
const kg = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");
const signed = (v: number) => `${v >= 0 ? "+" : ""}${kg(v)}`;

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ monat?: string }> }) {
  const now = currentMonth();
  const asked = (await searchParams).monat;
  const month = asked && /^\d{4}-\d{2}$/.test(asked) && asked <= now ? asked : now;
  const r = await monthlyReview(month);
  const running = month === now;
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);

  const cards: RecapCard[] = [];
  const tones: RecapTone[] = ["ember", "teal", "ink", "paper"];
  const push = (c: Omit<RecapCard, "tone">) => cards.push({ ...c, tone: tones[cards.length % tones.length] });

  cards.push({ kicker: running ? "Läuft noch" : "Rückblick", title: r.label, lines: ["Tippen, wischen oder Pfeiltasten."], tone: "ink" });

  if (r.food.logged > 0) {
    push({
      kicker: "Essen",
      value: nf.format(r.food.avgKcal),
      unit: "kcal am Tag",
      lines: [
        `An ${r.food.logged} von ${r.days} Tagen eingetragen.`,
        `Kalorienziel ${r.food.kcalHit}×, Proteinziel ${r.food.proteinHit}× getroffen.`,
        r.food.kcalHit >= r.food.logged * 0.8 ? "Die Kurve sitzt." : "Da ist noch Luft nach oben.",
      ],
    });
    push({
      kicker: "Protein",
      value: `${r.food.avgProtein}`,
      unit: `g am Tag, Ziel ${r.food.target.protein} g`,
      lines: [r.food.avgProtein >= r.food.target.protein ? "Ziel im Schnitt geschafft." : `Im Schnitt ${r.food.target.protein - r.food.avgProtein} g zu wenig.`],
    });
  }

  if (r.weight.last) {
    push({
      kicker: "Gewicht",
      value: r.weight.delta != null ? signed(r.weight.delta) : kg(r.weight.last.kg),
      unit: r.weight.delta != null ? "kg im Monat" : "kg, ein Eintrag",
      lines: [
        `Zuletzt ${kg(r.weight.last.kg)} kg, Ziel ${kg(r.weight.goalKg)} kg.`,
        `Plan sind ${signed(r.weight.planPerMonth)} kg im Monat.`,
        `${r.weight.count}× auf die Waage.`,
      ],
    });
  }

  if (r.training.total > 0) {
    push({
      kicker: "Training",
      value: String(r.training.total),
      unit: r.training.total === 1 ? "Einheit" : "Einheiten",
      lines: [
        `Push ${r.training.byType.push}, Pull ${r.training.byType.pull}, Legs ${r.training.byType.legs}.`,
        r.training.volume ? `${nf.format(r.training.volume)} kg bewegt.` : "Kein Gewicht erfasst.",
      ],
    });
  }

  const bestHabit = r.habits.find((h) => h.met > 0);
  if (bestHabit) {
    push({
      kicker: "Gewohnheiten",
      value: `${bestHabit.met}/${r.days}`,
      unit: `Tage ${bestHabit.name}`,
      lines: [
        r.habits
          .filter((h) => h.id !== bestHabit.id)
          .map((h) => `${h.name} ${h.met}`)
          .join(", ") || "Mehr war es nicht.",
        bestHabit.met >= r.days * 0.8 ? "Das ist eine Serie." : "Beim nächsten Monat mehr davon.",
      ],
    });
  }

  push({
    kicker: "Geld",
    value: eur(r.money.saved),
    unit: "gespart",
    lines: [`${eur(r.money.inflow)} rein, ${eur(r.money.outflow)} raus.`, r.money.over.length ? `Über Budget: ${r.money.over.map((b) => b.name).join(", ")}.` : "Alle Budgets eingehalten."],
  });

  if (r.tasksDone > 0) {
    push({ kicker: "Aufgaben", value: String(r.tasksDone), unit: r.tasksDone === 1 ? "erledigt" : "erledigt", lines: ["Abgehakt ist abgehakt."] });
  }

  const verdict =
    r.food.logged >= r.days * 0.8
      ? "Fast jeden Tag dabei. Weiter so."
      : r.food.logged > 0
        ? `An ${r.food.logged} von ${r.days} Tagen etwas eingetragen. Da geht mehr.`
        : "Diesen Monat lief fast nichts durch die App.";
  push({ kicker: running ? "Bis hierhin" : "Fazit", title: verdict, lines: ["Alle Zahlen stehen unter der Karte."] });

  return (
    <>
      <PageHead area="today" title="Rückblick" sub={running ? "Der Monat läuft noch" : `${r.days} Tage, an ${r.food.logged} davon etwas eingetragen`} />

      <div className="day-nav">
        <Link href={`/rueckblick?monat=${prev}`} aria-label="Vorheriger Monat">
          ‹
        </Link>
        <span>{r.label}</span>
        {next <= now ? (
          <Link href={`/rueckblick?monat=${next}`} aria-label="Nächster Monat">
            ›
          </Link>
        ) : (
          <span className="day-nav-placeholder" />
        )}
      </div>

      <Recap key={month} cards={cards} />

      <details className="recap-numbers">
        <summary>Alle Zahlen</summary>

        <div className="grid cols-2" style={{ marginTop: 24 }}>
          <section>
            <div className="block-head">
              <h2 className="block-title">Essen und Gewicht</h2>
              <Link className="block-link" href="/essen">
                Essen
              </Link>
            </div>
            <dl className="meta-list">
              <dt>Tage eingetragen</dt>
              <dd className="num">
                {r.food.logged} von {r.days}
              </dd>
              <dt>Ø Kalorien</dt>
              <dd className="num">
                {nf.format(r.food.avgKcal)} von {nf.format(r.food.target.kcal)}
              </dd>
              <dt>Ø Protein</dt>
              <dd className="num">
                {r.food.avgProtein} g von {r.food.target.protein} g
              </dd>
              <dt>Ziel getroffen</dt>
              <dd className="num">
                {r.food.kcalHit}× kcal, {r.food.proteinHit}× Protein
              </dd>
              {r.weight.last && (
                <>
                  <dt>Gewicht</dt>
                  <dd className="num">
                    {kg(r.weight.last.kg)} kg{r.weight.delta != null ? ` (${signed(r.weight.delta)} kg)` : ""}
                  </dd>
                  <dt>Ziel</dt>
                  <dd className="num">{kg(r.weight.goalKg)} kg</dd>
                </>
              )}
            </dl>
          </section>

          <section>
            <div className="block-head">
              <h2 className="block-title">Training und Aufgaben</h2>
              <Link className="block-link" href="/training">
                Training
              </Link>
            </div>
            <dl className="meta-list">
              <dt>Einheiten</dt>
              <dd className="num">{r.training.total}</dd>
              <dt>Push / Pull / Legs</dt>
              <dd className="num">
                {r.training.byType.push} / {r.training.byType.pull} / {r.training.byType.legs}
              </dd>
              <dt>Volumen</dt>
              <dd className="num">{nf.format(r.training.volume)} kg</dd>
              <dt>Aufgaben erledigt</dt>
              <dd className="num">{r.tasksDone}</dd>
            </dl>
          </section>
        </div>

        <div className="grid cols-2" style={{ marginTop: 28 }}>
          <section>
            <div className="block-head">
              <h2 className="block-title">Gewohnheiten</h2>
              <Link className="block-link" href="/gewohnheiten">
                Gewohnheiten
              </Link>
            </div>
            {r.habits.length ? (
              r.habits.map((h) => (
                <div key={h.id} className="habit-row">
                  <span>
                    <b>{h.name}</b>{" "}
                    <span className="muted small">
                      an {h.met} von {h.days} Tagen am Ziel
                    </span>
                  </span>
                  <span className="num">{Math.round((h.met / h.days) * 100)} %</span>
                  <div className="bar">
                    <div className="bar-fill bar-area" style={{ width: `${Math.min(100, (h.met / h.days) * 100)}%` }} />
                  </div>
                </div>
              ))
            ) : (
              <p className="small muted">Keine Gewohnheiten angelegt.</p>
            )}
          </section>

          <section>
            <div className="block-head">
              <h2 className="block-title">Geld</h2>
              <Link className="block-link" href={`/finanzen?monat=${month}`}>
                Finanzen
              </Link>
            </div>
            <dl className="meta-list">
              <dt>Rein</dt>
              <dd className="num">{eur(r.money.inflow)}</dd>
              <dt>Raus</dt>
              <dd className="num">{eur(r.money.outflow)}</dd>
              <dt>Gespart</dt>
              <dd className="num">{eur(r.money.saved)}</dd>
            </dl>
            {r.money.over.length > 0 && (
              <ul className="rows" style={{ marginTop: 12 }}>
                {r.money.over.map((b) => (
                  <li key={b.name} className="row">
                    <span className="row-main">
                      <span className="row-title">{b.name}</span>
                      <span className="row-meta">
                        {eur(b.actual)} von {eur(b.monthly)}
                      </span>
                    </span>
                    <span className="row-tail num neg">+{eur(b.actual - b.monthly)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </details>
    </>
  );
}
