"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { int, optStr, str } from "@/lib/form";
import * as kn from "@/lib/knowledge";

const refresh = () => revalidatePath("/", "layout");
const tagsOf = (f: FormData) => str(f, "tags").split(",").map((t) => t.trim()).filter(Boolean);

function noteFields(f: FormData) {
  return { title: str(f, "title") || "Ohne Titel", body: String(f.get("body") ?? ""), tags: tagsOf(f), folder: optStr(f, "folder"), goalId: int(f, "goalId"), source: optStr(f, "source") };
}

export async function createNoteAction(f: FormData) {
  await requireUser();
  const note = await kn.createNote("ui", noteFields(f));
  refresh();
  redirect(`/wissen/notiz/${note.id}`);
}

export async function updateNoteAction(f: FormData) {
  await requireUser();
  await kn.updateNote("ui", int(f, "id")!, noteFields(f));
  refresh();
}

export async function deleteNoteAction(f: FormData) {
  await requireUser();
  await kn.deleteNote("ui", int(f, "id")!);
  refresh();
  redirect("/wissen");
}

export async function updateFileAction(f: FormData) {
  await requireUser();
  await kn.updateFile("ui", int(f, "id")!, {
    name: str(f, "name") || undefined,
    folder: optStr(f, "folder"),
    tags: tagsOf(f),
    goalId: int(f, "goalId"),
    expiresAt: optStr(f, "expiresAt"),
  });
  refresh();
}

export async function deleteFileAction(f: FormData) {
  await requireUser();
  await kn.deleteFile("ui", int(f, "id")!);
  refresh();
  redirect("/wissen?tab=dateien");
}

export async function retryIndexAction() {
  await requireUser();
  await kn.retryFailed();
  refresh();
}
