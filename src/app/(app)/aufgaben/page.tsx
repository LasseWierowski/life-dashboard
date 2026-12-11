import { FolderPlus, Plus } from "lucide-react";
import { createProjectAction, createTaskAction } from "@/app/(app)/actions";
import { CardHead, PageHead } from "@/components/page-head";
import { TaskList } from "@/components/task-list";
import { TaskFields } from "@/components/tasks";
import { listProjects, listTasks } from "@/lib/services";

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ projekt?: string }> }) {
  const projectId = Number((await searchParams).projekt) || undefined;
  const [projects, open] = await Promise.all([listProjects(), listTasks({ status: "open", projectId })]);

  return (
    <>
      <PageHead area="tasks" title="Aufgaben" sub={`${open.length} offen`} />
      <div className="grid cols-main-side">
        <div className="stack-lg">
          <TaskList projectId={projectId} />
        </div>

        <aside className="stack-lg sticky-side side-first">
          <form action={createTaskAction} className="card stack">
            <CardHead area="tasks" Icon={Plus} title="Neue Aufgabe" />
            <input className="input" name="title" placeholder="Was ist zu tun?" required autoComplete="off" />
            <details>
              <summary className="muted">Fällig, Projekt, Priorität, Wiederholung</summary>
              <div style={{ marginTop: 12 }}>
                <TaskFields projects={projects} />
              </div>
            </details>
            {projectId && <input type="hidden" name="projectId" value={projectId} />}
            <button className="button button-area area-tasks" type="submit">
              Hinzufügen
            </button>
          </form>
          <section className="card">
            <CardHead area="tasks" Icon={FolderPlus} title="Projekte" />
            <form action={createProjectAction} className="inline-form">
              <input className="input" name="name" placeholder="Neues Projekt…" required autoComplete="off" />
              <button className="button button-small" type="submit">
                Anlegen
              </button>
            </form>
          </section>
        </aside>
      </div>
    </>
  );
}
