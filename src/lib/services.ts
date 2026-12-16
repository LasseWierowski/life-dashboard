// Fachlogik für UI, MCP und Worker. Jede Änderung landet im audit_log.
import { and, asc, desc, eq, gte, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, events, goals, projects, reminders, tasks } from "@/db/schema";
import { berlinDay, nextOccurrence, type Recurrence } from "./time";

export type Actor = "ui" | "mcp" | "system";

type Task = typeof tasks.$inferSelect;
type TaskInput = Partial<Pick<Task, "notes" | "projectId" | "parentTaskId" | "goalId" | "priority" | "dueAt" | "recurrenceRule">>;
type EventRow = typeof events.$inferSelect;
type EventInput = Partial<Pick<EventRow, "endsAt" | "allDay" | "location" | "notes" | "goalId" | "taskId">>;

export async function audit(actor: Actor, action: string, entity: string, entityId: number | null, payload?: unknown) {
  await db.insert(auditLog).values({ actor, action, entity, entityId, payload: payload ?? null });
}

export const one = <T>(rows: T[], what: string) => {
  if (!rows[0]) throw new Error(`${what} nicht gefunden`);
  return rows[0];
};

// Aufgaben

export async function createTask(actor: Actor, input: TaskInput & { title: string }) {
  const [task] = await db.insert(tasks).values(input).returning();
  await audit(actor, "create", "task", task.id, input);
  return task;
}

export async function updateTask(actor: Actor, id: number, patch: TaskInput & { title?: string; status?: string }) {
  const values: Partial<Task> = { ...patch, updatedAt: new Date() };
  if (patch.status === "done") values.completedAt = new Date();
  if (patch.status === "open") values.completedAt = null;
  const task = one(await db.update(tasks).set(values).where(eq(tasks.id, id)).returning(), "Aufgabe");
  await audit(actor, "update", "task", id, patch);
  return task;
}

export async function completeTask(actor: Actor, id: number) {
  const task = one(
    await db.update(tasks).set({ status: "done", completedAt: new Date(), updatedAt: new Date() }).where(eq(tasks.id, id)).returning(),
    "Aufgabe",
  );
  await audit(actor, "complete", "task", id);
  let next: Task | null = null;
  if (task.recurrenceRule) {
    const base = task.dueAt ?? new Date();
    next = await createTask("system", {
      title: task.title,
      notes: task.notes,
      projectId: task.projectId,
      parentTaskId: task.parentTaskId,
      goalId: task.goalId,
      priority: task.priority,
      recurrenceRule: task.recurrenceRule,
      dueAt: nextOccurrence(base, task.recurrenceRule as Recurrence),
    });
  }
  return { task, next };
}

export async function listTasks(opts: { status?: "open" | "done" | "all"; projectId?: number; goalId?: number; dueBefore?: Date; limit?: number } = {}) {
  const conds = [];
  const status = opts.status ?? "open";
  if (status !== "all") conds.push(eq(tasks.status, status));
  else conds.push(or(eq(tasks.status, "open"), eq(tasks.status, "done")));
  if (opts.projectId) conds.push(eq(tasks.projectId, opts.projectId));
  if (opts.goalId) conds.push(eq(tasks.goalId, opts.goalId));
  if (opts.dueBefore) conds.push(lt(tasks.dueAt, opts.dueBefore));
  return db
    .select()
    .from(tasks)
    .where(and(...conds))
    .orderBy(
      status === "done" ? desc(tasks.completedAt) : sql`${tasks.dueAt} asc nulls last`,
      desc(tasks.priority),
      asc(tasks.id),
    )
    .limit(opts.limit ?? 200);
}

export const getTask = async (id: number) => (await db.select().from(tasks).where(eq(tasks.id, id)))[0] ?? null;

// Projekte

export async function createProject(actor: Actor, input: { name: string; description?: string | null; goalId?: number | null }) {
  const [project] = await db.insert(projects).values(input).returning();
  await audit(actor, "create", "project", project.id, input);
  return project;
}

export const listProjects = (includeArchived = false) =>
  db
    .select()
    .from(projects)
    .where(includeArchived ? undefined : isNull(projects.archivedAt))
    .orderBy(asc(projects.name));

// Termine

export async function createEvent(
  actor: Actor,
  input: EventInput & { title: string; startsAt: Date; remindMinutesBefore?: number | null },
) {
  const { remindMinutesBefore, ...values } = input;
  const [event] = await db.insert(events).values(values).returning();
  await audit(actor, "create", "event", event.id, input);
  if (remindMinutesBefore != null) {
    await setReminder(actor, {
      targetType: "event",
      targetId: event.id,
      remindAt: new Date(+event.startsAt - remindMinutesBefore * 60_000),
    });
  }
  return event;
}

export async function updateEvent(actor: Actor, id: number, patch: EventInput & { title?: string; startsAt?: Date }) {
  const event = one(await db.update(events).set({ ...patch, updatedAt: new Date() }).where(eq(events.id, id)).returning(), "Termin");
  await audit(actor, "update", "event", id, patch);
  return event;
}

/** Verschiebt einen Termin und zieht noch nicht verschickte Erinnerungen mit. */
export async function moveEvent(actor: Actor, id: number, startsAt: Date, endsAt: Date) {
  const before = one(await db.select().from(events).where(eq(events.id, id)), "Termin");
  const event = one(await db.update(events).set({ startsAt, endsAt, updatedAt: new Date() }).where(eq(events.id, id)).returning(), "Termin");
  const deltaMs = +startsAt - +before.startsAt;
  if (deltaMs !== 0) {
    await db
      .update(reminders)
      .set({ remindAt: sql`${reminders.remindAt} + make_interval(secs => ${deltaMs / 1000})` })
      .where(and(eq(reminders.targetType, "event"), eq(reminders.targetId, id), isNull(reminders.sentAt)));
  }
  await audit(actor, "move", "event", id, { startsAt, endsAt });
  return event;
}

export async function deleteEvent(actor: Actor, id: number) {
  one(await db.delete(events).where(eq(events.id, id)).returning(), "Termin");
  await db.delete(reminders).where(and(eq(reminders.targetType, "event"), eq(reminders.targetId, id), isNull(reminders.sentAt)));
  await audit(actor, "delete", "event", id);
}

export const getEvent = async (id: number) => (await db.select().from(events).where(eq(events.id, id)))[0] ?? null;

/** Termine, die sich mit [from, to) überschneiden. */
export const listEvents = (from: Date, to: Date) =>
  db
    .select()
    .from(events)
    .where(and(lt(events.startsAt, to), or(gte(events.startsAt, from), gte(events.endsAt, from))))
    .orderBy(asc(events.startsAt));

// Erinnerungen

export async function setReminder(
  actor: Actor,
  input: { targetType: "task" | "event" | "custom"; targetId?: number | null; message?: string | null; remindAt: Date },
) {
  const [reminder] = await db.insert(reminders).values(input).returning();
  await audit(actor, "create", "reminder", reminder.id, input);
  return reminder;
}

// Ziele

export async function createGoal(actor: Actor, input: { title: string; description?: string | null; targetDate?: string | null }) {
  const [goal] = await db.insert(goals).values(input).returning();
  await audit(actor, "create", "goal", goal.id, input);
  return goal;
}

export async function updateGoal(
  actor: Actor,
  id: number,
  patch: { title?: string; description?: string | null; status?: string; targetDate?: string | null },
) {
  const goal = one(await db.update(goals).set({ ...patch, updatedAt: new Date() }).where(eq(goals.id, id)).returning(), "Ziel");
  await audit(actor, "update", "goal", id, patch);
  return goal;
}

export const listGoals = (status?: string) =>
  db
    .select()
    .from(goals)
    .where(status ? eq(goals.status, status) : undefined)
    .orderBy(asc(goals.status), asc(goals.targetDate), asc(goals.id));

// Überblick

export async function todayOverview(now = new Date()) {
  const { start, end } = berlinDay(now);
  const [todayEvents, dueToday, overdue] = await Promise.all([
    listEvents(start, end),
    db
      .select()
      .from(tasks)
      .where(and(eq(tasks.status, "open"), gte(tasks.dueAt, start), lt(tasks.dueAt, end)))
      .orderBy(asc(tasks.dueAt), desc(tasks.priority)),
    db
      .select()
      .from(tasks)
      .where(and(eq(tasks.status, "open"), lt(tasks.dueAt, start)))
      .orderBy(asc(tasks.dueAt), desc(tasks.priority)),
  ]);
  return { start, end, events: todayEvents, dueToday, overdue };
}

export async function overdueTasks(now = new Date()) {
  return db
    .select()
    .from(tasks)
    .where(and(eq(tasks.status, "open"), lte(tasks.dueAt, now)))
    .orderBy(asc(tasks.dueAt));
}
