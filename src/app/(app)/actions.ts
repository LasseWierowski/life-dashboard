"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createNote } from "@/lib/knowledge";
import * as svc from "@/lib/services";
import { saveSettings } from "@/lib/settings";
import { addItems } from "@/lib/shopping";
import { cleanWidgets } from "@/lib/widgets";
import { optionalDate, parseDateInput, RECURRENCE, type Recurrence } from "@/lib/time";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const optStr = (f: FormData, k: string) => str(f, k) || null;
const optInt = (f: FormData, k: string) => (str(f, k) ? Number(str(f, k)) : null);
const recurrence = (f: FormData) => (RECURRENCE.includes(str(f, "recurrence") as Recurrence) ? str(f, "recurrence") : null);

function refresh() {
  revalidatePath("/", "layout");
}

function taskFields(f: FormData) {
  return {
    notes: optStr(f, "notes"),
    projectId: optInt(f, "projectId"),
    priority: Number(str(f, "priority") || 0),
    dueAt: optionalDate(f.get("dueAt")),
    recurrenceRule: recurrence(f),
  };
}

export async function createTaskAction(f: FormData) {
  await requireUser();
  const title = str(f, "title");
  if (!title) return;
  await svc.createTask("ui", { title, ...taskFields(f) });
  refresh();
}

export async function updateTaskAction(f: FormData) {
  await requireUser();
  await svc.updateTask("ui", Number(str(f, "id")), { title: str(f, "title"), ...taskFields(f) });
  refresh();
  redirect("/aufgaben");
}

export async function toggleTaskAction(f: FormData) {
  await requireUser();
  const id = Number(str(f, "id"));
  if (str(f, "done") === "1") await svc.updateTask("ui", id, { status: "open" });
  else await svc.completeTask("ui", id);
  refresh();
}

export async function deleteTaskAction(f: FormData) {
  await requireUser();
  await svc.updateTask("ui", Number(str(f, "id")), { status: "cancelled" });
  refresh();
  redirect("/aufgaben");
}

export async function createProjectAction(f: FormData) {
  await requireUser();
  const name = str(f, "name");
  if (!name) return;
  await svc.createProject("ui", { name });
  refresh();
}

function eventFields(f: FormData) {
  const allDay = f.get("allDay") === "on";
  return {
    allDay,
    endsAt: optionalDate(f.get("endsAt")),
    location: optStr(f, "location"),
    notes: optStr(f, "notes"),
  };
}

export async function createEventAction(f: FormData) {
  await requireUser();
  const title = str(f, "title");
  const starts = str(f, "startsAt");
  if (!title || !starts) return;
  await svc.createEvent("ui", {
    title,
    startsAt: parseDateInput(starts),
    remindMinutesBefore: optInt(f, "remind"),
    ...eventFields(f),
  });
  refresh();
}

export async function updateEventAction(f: FormData) {
  await requireUser();
  await svc.updateEvent("ui", Number(str(f, "id")), {
    title: str(f, "title"),
    startsAt: parseDateInput(str(f, "startsAt")),
    ...eventFields(f),
  });
  refresh();
  redirect("/kalender");
}

export async function deleteEventAction(f: FormData) {
  await requireUser();
  await svc.deleteEvent("ui", Number(str(f, "id")));
  refresh();
  redirect("/kalender");
}

/** Schnellerfassung aus der Kopfzeile. Einkauf: mehrere Artikel mit Komma trennen. */
export async function quickCaptureAction(f: FormData) {
  await requireUser();
  const text = str(f, "text");
  if (!text) return;
  const kind = str(f, "kind");
  if (kind === "shop") await addItems("ui", null, text.split(",").map((name) => ({ name })));
  else if (kind === "note") await createNote("ui", { title: text.slice(0, 120), body: text.length > 120 ? text : "" });
  else await svc.createTask("ui", { title: text });
  refresh();
}

export async function createGoalAction(f: FormData) {
  await requireUser();
  const title = str(f, "title");
  if (!title) return;
  await svc.createGoal("ui", { title, description: optStr(f, "description"), targetDate: str(f, "targetDate") || null });
  refresh();
}

export async function setGoalStatusAction(f: FormData) {
  await requireUser();
  await svc.updateGoal("ui", Number(str(f, "id")), { status: str(f, "status") });
  refresh();
}

/** Die Kacheln der Heute-Seite neu anordnen. */
export async function saveWidgetsAction(f: FormData) {
  await requireUser();
  await saveSettings("ui", { widgets: cleanWidgets(str(f, "widgets").split(",").filter(Boolean)) });
  refresh();
  redirect("/");
}
