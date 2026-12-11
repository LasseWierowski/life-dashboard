import Link from "next/link";
import { createProjectAction, createTaskAction } from "@/app/(app)/actions";
import { TaskFields, TaskRow } from "@/components/tasks";
import { listProjects, listTasks } from "@/lib/services";

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ projekt?: string }> }) {
  const projectId = Number((await searchParams).projekt) || undefined;
  const [projects, open, done] = await Promise.all([
    listProjects(),
    listTasks({ status: "open", projectId }),
    listTasks({ status: "done", projectId, limit: 20 }),
  ]);
  const byId = new Map(projects.map((p) => [p.id, p]));

  return (
    <>
      <h1 className="page-title">Aufgaben</h1>
      <p className="page-sub">{open.length} offen</p>

      <nav className="chips">
        <Link href="/aufgaben" className="chip" aria-current={!projectId ? "page" : undefined}>
          Alle
        </Link>
        {projects.map((p) => (
          <Link key={p.id} href={`/aufgaben?projekt=${p.id}`} className="chip" aria-current={projectId === p.id ? "page" : undefined}>
            {p.name}
          </Link>
        ))}
      </nav>

      <form action={createTaskAction} className="card stack">
        <input className="input" name="title" placeholder="Neue Aufgabe…" required autoComplete="off" />
        <details>
          <summary className="muted">Details</summary>
          <div style={{ marginTop: 12 }}>
            <TaskFields projects={projects} />
          </div>
        </details>
        {projectId && <input type="hidden" name="projectId" value={projectId} />}
        <button className="button" type="submit">
          Hinzufügen
        </button>
      </form>

      <section className="section">
        {open.length ? (
          <ul className="list card">
            {open.map((t) => (
              <TaskRow key={t.id} task={t} project={t.projectId ? byId.get(t.projectId) : undefined} />
            ))}
          </ul>
        ) : (
          <p className="card muted">Nichts offen.</p>
        )}
      </section>

      {done.length > 0 && (
        <details className="section">
          <summary className="section-title">Erledigt</summary>
          <ul className="list card">
            {done.map((t) => (
              <TaskRow key={t.id} task={t} project={t.projectId ? byId.get(t.projectId) : undefined} />
            ))}
          </ul>
        </details>
      )}

      <section className="section">
        <h2 className="section-title">Projekte</h2>
        <form action={createProjectAction} className="inline-form">
          <input className="input" name="name" placeholder="Neues Projekt…" required autoComplete="off" />
          <button className="button button-small" type="submit">
            Anlegen
          </button>
        </form>
      </section>
    </>
  );
}
