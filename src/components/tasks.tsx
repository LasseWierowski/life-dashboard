import { Repeat } from "lucide-react";
import Link from "next/link";
import { toggleTaskAction } from "@/app/(app)/actions";
import type { projects, tasks } from "@/db/schema";
import { fmtShort, RECURRENCE, RECURRENCE_LABEL, type Recurrence, toLocalInput } from "@/lib/time";

type Task = typeof tasks.$inferSelect;
type Project = typeof projects.$inferSelect;

const PRIORITY = ["Keine", "Niedrig", "Mittel", "Hoch"];

export function TaskRow({ task, project, selected }: { task: Task; project?: Project; selected?: boolean }) {
  const done = task.status === "done";
  const overdue = !done && task.dueAt && task.dueAt < new Date();
  return (
    <li className={selected ? "row row-selected" : "row"}>
      <form action={toggleTaskAction}>
        <input type="hidden" name="id" value={task.id} />
        <input type="hidden" name="done" value={done ? "1" : "0"} />
        <button className={`check${done ? " checked" : ""}`} aria-label={done ? "Wieder öffnen" : "Abhaken"} />
      </form>
      <Link href={`/aufgaben/${task.id}`} className="row-main">
        <span className={done ? "row-title done" : "row-title"}>
          {task.priority === 3 && <span className="prio">!</span>}
          {task.title}
        </span>
        <span className="row-meta">
          {task.dueAt && <span className={overdue ? "overdue" : undefined}>{fmtShort(task.dueAt)}</span>}
          {project && <span>{project.name}</span>}
          {task.recurrenceRule && (
            <span className="inline-icon">
              <Repeat aria-hidden /> {RECURRENCE_LABEL[task.recurrenceRule as Recurrence]}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

export function TaskFields({ task, projects }: { task?: Task; projects: Project[] }) {
  return (
    <>
      <div className="field-row">
        <div className="field">
          <label htmlFor="dueAt">Fällig</label>
          <input className="input" type="datetime-local" id="dueAt" name="dueAt" defaultValue={toLocalInput(task?.dueAt)} />
        </div>
        <div className="field">
          <label htmlFor="projectId">Projekt</label>
          <select className="input" id="projectId" name="projectId" defaultValue={task?.projectId ?? ""}>
            <option value="">–</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="priority">Priorität</label>
          <select className="input" id="priority" name="priority" defaultValue={task?.priority ?? 0}>
            {PRIORITY.map((p, i) => (
              <option key={i} value={i}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="recurrence">Wiederholung</label>
          <select className="input" id="recurrence" name="recurrence" defaultValue={task?.recurrenceRule ?? ""}>
            <option value="">Keine</option>
            {RECURRENCE.map((r) => (
              <option key={r} value={r}>
                {RECURRENCE_LABEL[r]}
              </option>
            ))}
          </select>
        </div>
      </div>
    </>
  );
}
