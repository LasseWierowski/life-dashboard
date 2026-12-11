import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as svc from "./services";
import { berlinDay, parseDateInput, RECURRENCE, toBerlinIso } from "./time";

const ser = (v: unknown): unknown => {
  if (v instanceof Date) return toBerlinIso(v);
  if (Array.isArray(v)) return v.map(ser);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase()), ser(x)]));
  return v;
};

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(ser(data), null, 2) }] });

const dateStr = z
  .string()
  .describe('ISO 8601. Ohne Offset gilt Europe/Berlin, z. B. "2026-12-12T09:30" oder "2026-12-12".');
const optDate = (v: string | null | undefined) => (v === undefined ? undefined : v === null ? null : parseDateInput(v));
const priority = z.number().int().min(0).max(3).describe("0 keine, 1 niedrig, 2 mittel, 3 hoch");
const recurrence = z.enum(RECURRENCE).describe("Wiederholung; beim Abhaken entsteht die nächste Aufgabe");

const taskFields = {
  notes: z.string().nullish(),
  project_id: z.number().int().nullish(),
  parent_task_id: z.number().int().nullish(),
  goal_id: z.number().int().nullish(),
  priority: priority.optional(),
  due_at: dateStr.nullish(),
  recurrence_rule: recurrence.nullish(),
};

type TaskArgs = { [K in keyof typeof taskFields]?: z.infer<(typeof taskFields)[K]> };
const taskInput = (a: TaskArgs) => ({
  notes: a.notes,
  projectId: a.project_id,
  parentTaskId: a.parent_task_id,
  goalId: a.goal_id,
  priority: a.priority,
  dueAt: optDate(a.due_at),
  recurrenceRule: a.recurrence_rule,
});

const eventFields = {
  ends_at: dateStr.nullish(),
  all_day: z.boolean().optional(),
  location: z.string().nullish(),
  notes: z.string().nullish(),
  goal_id: z.number().int().nullish(),
  task_id: z.number().int().nullish(),
};
type EventArgs = { [K in keyof typeof eventFields]?: z.infer<(typeof eventFields)[K]> };
const eventInput = (a: EventArgs) => ({
  endsAt: optDate(a.ends_at),
  allDay: a.all_day,
  location: a.location,
  notes: a.notes,
  goalId: a.goal_id,
  taskId: a.task_id,
});

export function createMcpServer() {
  const server = new McpServer(
    { name: "life-dashboard", version: "1.0.0" },
    { instructions: "Lasses Life Dashboard: Aufgaben, Projekte, Termine, Erinnerungen und Ziele. Zeitzone Europe/Berlin." },
  );
  const actor = "mcp" as const;

  server.registerTool(
    "today_overview",
    { description: "Heutige Termine, heute fällige und überfällige Aufgaben.", inputSchema: {}, annotations: { readOnlyHint: true } },
    async () => ok(await svc.todayOverview()),
  );

  server.registerTool(
    "task_create",
    { description: "Neue Aufgabe anlegen.", inputSchema: { title: z.string().min(1), ...taskFields } },
    async (a) => ok(await svc.createTask(actor, { title: a.title, ...taskInput(a) })),
  );

  server.registerTool(
    "task_update",
    {
      description: "Aufgabe ändern. Nur übergebene Felder werden geändert; null leert ein Feld.",
      inputSchema: { id: z.number().int(), title: z.string().min(1).optional(), status: z.enum(["open", "done", "cancelled"]).optional(), ...taskFields },
    },
    async ({ id, title, status, ...a }) => ok(await svc.updateTask(actor, id, { title, status, ...taskInput(a) })),
  );

  server.registerTool(
    "task_complete",
    { description: "Aufgabe abhaken. Bei Wiederholung wird die nächste angelegt.", inputSchema: { id: z.number().int() } },
    async ({ id }) => ok(await svc.completeTask(actor, id)),
  );

  server.registerTool(
    "task_list",
    {
      description: "Aufgaben auflisten.",
      inputSchema: {
        status: z.enum(["open", "done", "all"]).optional().describe("Standard: open"),
        project_id: z.number().int().optional(),
        goal_id: z.number().int().optional(),
        due_before: dateStr.optional(),
        limit: z.number().int().min(1).max(500).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (a) =>
      ok(
        await svc.listTasks({
          status: a.status,
          projectId: a.project_id,
          goalId: a.goal_id,
          dueBefore: a.due_before ? parseDateInput(a.due_before) : undefined,
          limit: a.limit,
        }),
      ),
  );

  server.registerTool(
    "project_create",
    { description: "Projekt anlegen.", inputSchema: { name: z.string().min(1), description: z.string().nullish(), goal_id: z.number().int().nullish() } },
    async (a) => ok(await svc.createProject(actor, { name: a.name, description: a.description, goalId: a.goal_id })),
  );

  server.registerTool(
    "project_list",
    { description: "Projekte auflisten.", inputSchema: { include_archived: z.boolean().optional() }, annotations: { readOnlyHint: true } },
    async (a) => ok(await svc.listProjects(a.include_archived)),
  );

  server.registerTool(
    "event_create",
    {
      description: "Termin anlegen, optional mit Erinnerung X Minuten vorher (per Telegram).",
      inputSchema: { title: z.string().min(1), starts_at: dateStr, ...eventFields, remind_minutes_before: z.number().int().min(0).optional() },
    },
    async (a) =>
      ok(
        await svc.createEvent(actor, {
          title: a.title,
          startsAt: parseDateInput(a.starts_at),
          remindMinutesBefore: a.remind_minutes_before,
          ...eventInput(a),
        }),
      ),
  );

  server.registerTool(
    "event_update",
    {
      description: "Termin ändern. Nur übergebene Felder werden geändert; delete=true löscht den Termin.",
      inputSchema: { id: z.number().int(), title: z.string().min(1).optional(), starts_at: dateStr.optional(), delete: z.boolean().optional(), ...eventFields },
    },
    async ({ id, title, starts_at, delete: del, ...a }) => {
      if (del) {
        await svc.deleteEvent(actor, id);
        return ok({ deleted: id });
      }
      return ok(await svc.updateEvent(actor, id, { title, startsAt: starts_at ? parseDateInput(starts_at) : undefined, ...eventInput(a) }));
    },
  );

  server.registerTool(
    "event_list",
    {
      description: "Termine in einem Zeitraum (Standard: heute bis in 7 Tagen).",
      inputSchema: { from: dateStr.optional(), to: dateStr.optional() },
      annotations: { readOnlyHint: true },
    },
    async (a) => {
      const from = a.from ? parseDateInput(a.from) : berlinDay().start;
      const to = a.to ? parseDateInput(a.to) : berlinDay(new Date(), 7).end;
      return ok(await svc.listEvents(from, to));
    },
  );

  server.registerTool(
    "reminder_set",
    {
      description: "Erinnerung per Telegram setzen, für eine Aufgabe, einen Termin oder frei mit Text.",
      inputSchema: {
        remind_at: dateStr,
        target_type: z.enum(["task", "event", "custom"]).optional().describe("Standard: custom"),
        target_id: z.number().int().optional(),
        message: z.string().optional(),
      },
    },
    async (a) =>
      ok(
        await svc.setReminder(actor, {
          targetType: a.target_type ?? "custom",
          targetId: a.target_id,
          message: a.message,
          remindAt: parseDateInput(a.remind_at),
        }),
      ),
  );

  const goalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");

  server.registerTool(
    "goal_create",
    { description: "Ziel anlegen.", inputSchema: { title: z.string().min(1), description: z.string().nullish(), target_date: goalDate.nullish() } },
    async (a) => ok(await svc.createGoal(actor, { title: a.title, description: a.description, targetDate: a.target_date })),
  );

  server.registerTool(
    "goal_list",
    { description: "Ziele auflisten.", inputSchema: { status: z.enum(["active", "done", "archived"]).optional() }, annotations: { readOnlyHint: true } },
    async (a) => ok(await svc.listGoals(a.status)),
  );

  server.registerTool(
    "goal_update",
    {
      description: "Ziel ändern.",
      inputSchema: {
        id: z.number().int(),
        title: z.string().min(1).optional(),
        description: z.string().nullish(),
        status: z.enum(["active", "done", "archived"]).optional(),
        target_date: goalDate.nullish(),
      },
    },
    async ({ id, target_date, ...a }) => ok(await svc.updateGoal(actor, id, { ...a, targetDate: target_date })),
  );

  return server;
}
