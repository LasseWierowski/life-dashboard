import { Check, Plus, RotateCcw, Target } from "lucide-react";
import { createGoalAction, setGoalStatusAction } from "@/app/(app)/actions";
import { EmptyState } from "@/components/illustrations";
import { CardHead, PageHead } from "@/components/page-head";
import { listGoals } from "@/lib/services";

const fmtDate = (d: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d));

export default async function GoalsPage() {
  const goals = await listGoals();
  const active = goals.filter((g) => g.status === "active");
  const done = goals.filter((g) => g.status === "done");

  return (
    <>
      <PageHead area="goals" title="Goals" sub={`${active.length} aktiv${done.length ? `, ${done.length} erreicht` : ""}`} />
      <div className="grid cols-main-side area-goals">
        <div className="stack-lg">
          {active.length ? (
            <ul className="list card">
              {active.map((g) => (
                <li key={g.id} className="row">
                  <span className="card-head-icon">
                    <Target aria-hidden />
                  </span>
                  <span className="row-main">
                    <span className="row-title">{g.title}</span>
                    <span className="row-meta">
                      {g.targetDate && <span>bis {fmtDate(g.targetDate)}</span>}
                      {g.description && <span>{g.description}</span>}
                    </span>
                  </span>
                  <form action={setGoalStatusAction}>
                    <input type="hidden" name="id" value={g.id} />
                    <input type="hidden" name="status" value="done" />
                    <button className="icon-button" aria-label={`${g.title} als erreicht markieren`} title="Erreicht">
                      <Check aria-hidden />
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <div className="card">
              <EmptyState kind="goals" title="Noch keine Ziele">
                Lege rechts dein erstes Ziel an. Aufgaben, Notizen und Dateien kannst du später einem Ziel zuordnen.
              </EmptyState>
            </div>
          )}
          {done.length > 0 && (
            <details>
              <summary className="section-title">Erreicht ({done.length})</summary>
              <ul className="list card">
                {done.map((g) => (
                  <li key={g.id} className="row">
                    <span className="row-main">
                      <span className="row-title done">{g.title}</span>
                    </span>
                    <form action={setGoalStatusAction}>
                      <input type="hidden" name="id" value={g.id} />
                      <input type="hidden" name="status" value="active" />
                      <button className="icon-button" aria-label={`${g.title} wieder aktivieren`} title="Wieder aktivieren">
                        <RotateCcw aria-hidden />
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <aside className="side-first">
          <form action={createGoalAction} className="card stack">
            <CardHead area="goals" Icon={Plus} title="Neues Ziel" />
            <input className="input" name="title" placeholder="z. B. 80 kg erreichen" required autoComplete="off" />
            <textarea className="input" name="description" rows={2} placeholder="Warum / wie (optional)" />
            <div className="field">
              <label htmlFor="targetDate">Zieldatum</label>
              <input className="input" type="date" id="targetDate" name="targetDate" />
            </div>
            <button className="button button-area" type="submit">
              Anlegen
            </button>
          </form>
        </aside>
      </div>
    </>
  );
}
