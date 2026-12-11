import { CheckCheck, FolderKanban } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/illustrations";
import { TaskRow } from "@/components/tasks";
import { listProjects, listTasks } from "@/lib/services";

/** Linke Spalte auf Desktop: Projekt-Filter, offene und erledigte Aufgaben. */
export async function TaskList({ projectId, selectedId }: { projectId?: number; selectedId?: number }) {
  const [projects, open, done] = await Promise.all([listProjects(), listTasks({ status: "open", projectId }), listTasks({ status: "done", projectId, limit: 20 })]);
  const byId = new Map(projects.map((p) => [p.id, p]));
  return (
    <div className="area-tasks">
      <nav className="chips">
        <Link href="/aufgaben" className="chip" aria-current={!projectId ? "page" : undefined}>
          Alle
        </Link>
        {projects.map((p) => (
          <Link key={p.id} href={`/aufgaben?projekt=${p.id}`} className="chip inline-icon" aria-current={projectId === p.id ? "page" : undefined}>
            <FolderKanban aria-hidden /> {p.name}
          </Link>
        ))}
      </nav>
      {open.length ? (
        <ul className="list card">
          {open.map((t) => (
            <TaskRow key={t.id} task={t} project={t.projectId ? byId.get(t.projectId) : undefined} selected={t.id === selectedId} />
          ))}
        </ul>
      ) : (
        <div className="card">
          <EmptyState kind="done" title="Nichts offen">
            Neue Aufgaben legst du rechts oder oben in der Schnellerfassung an.
          </EmptyState>
        </div>
      )}
      {done.length > 0 && (
        <details className="section">
          <summary className="section-title inline-icon">
            <CheckCheck aria-hidden /> Erledigt ({done.length})
          </summary>
          <ul className="list card">
            {done.map((t) => (
              <TaskRow key={t.id} task={t} project={t.projectId ? byId.get(t.projectId) : undefined} selected={t.id === selectedId} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
