import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteTaskAction, updateTaskAction } from "@/app/(app)/actions";
import { CardHead, PageHead } from "@/components/page-head";
import { TaskList } from "@/components/task-list";
import { TaskFields } from "@/components/tasks";
import { getTask, listProjects } from "@/lib/services";

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const task = await getTask(Number((await params).id));
  if (!task) notFound();
  const projects = await listProjects();

  return (
    <>
      <Link href="/aufgaben" className="back inline-icon desktop-hidden">
        <ArrowLeft aria-hidden /> Aufgaben
      </Link>
      <PageHead area="tasks" title="Aufgaben" sub="Bearbeiten" />
      <div className="grid cols-main-side">
        <div className="mobile-hidden">
          <TaskList selectedId={task.id} />
        </div>
        <aside className="stack-lg sticky-side">
          <form action={updateTaskAction} className="card stack">
            <CardHead area="tasks" Icon={Pencil} title="Aufgabe bearbeiten" />
            <input type="hidden" name="id" value={task.id} />
            <div className="field">
              <label htmlFor="title">Titel</label>
              <input className="input" id="title" name="title" required defaultValue={task.title} />
            </div>
            <TaskFields task={task} projects={projects} />
            <div className="field">
              <label htmlFor="notes">Notizen</label>
              <textarea className="input" id="notes" name="notes" rows={4} defaultValue={task.notes ?? ""} />
            </div>
            <button className="button button-area area-tasks" type="submit">
              Speichern
            </button>
            <button className="button-ghost danger inline-icon" type="submit" formAction={deleteTaskAction}>
              <Trash2 aria-hidden /> Aufgabe löschen
            </button>
          </form>
        </aside>
      </div>
    </>
  );
}
