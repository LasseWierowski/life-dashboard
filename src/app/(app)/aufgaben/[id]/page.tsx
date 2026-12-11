import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteTaskAction, updateTaskAction } from "@/app/(app)/actions";
import { TaskFields } from "@/components/tasks";
import { getTask, listProjects } from "@/lib/services";

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const task = await getTask(Number((await params).id));
  if (!task) notFound();
  const projects = await listProjects();

  return (
    <>
      <Link href="/aufgaben" className="back">
        ← Aufgaben
      </Link>
      <h1 className="page-title">Aufgabe bearbeiten</h1>
      <form action={updateTaskAction} className="card stack" style={{ marginTop: 16 }}>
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
        <button className="button" type="submit">
          Speichern
        </button>
      </form>
      <form action={deleteTaskAction}>
        <input type="hidden" name="id" value={task.id} />
        <button className="button-ghost danger" type="submit">
          Aufgabe löschen
        </button>
      </form>
    </>
  );
}
