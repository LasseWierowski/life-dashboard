"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { int, num, optStr, str } from "@/lib/form";
import * as shop from "@/lib/shopping";

const refresh = () => revalidatePath("/", "layout");

export async function createListAction(f: FormData) {
  await requireUser();
  const list = await shop.createList("ui", str(f, "name"));
  refresh();
  redirect(`/einkauf/${list.id}`);
}

export async function renameListAction(f: FormData) {
  await requireUser();
  const name = str(f, "name");
  if (name) await shop.updateList("ui", int(f, "id")!, { name });
  refresh();
}

export async function archiveListAction(f: FormData) {
  await requireUser();
  await shop.updateList("ui", int(f, "id")!, { archived: str(f, "archived") === "1" });
  refresh();
  redirect("/einkauf");
}

export async function deleteListAction(f: FormData) {
  await requireUser();
  await shop.deleteList("ui", int(f, "id")!);
  refresh();
  redirect("/einkauf");
}

export async function addItemAction(f: FormData) {
  await requireUser();
  const name = str(f, "name");
  if (!name) return;
  await shop.addItems("ui", int(f, "listId"), [{ name, quantity: num(f, "quantity"), unit: optStr(f, "unit") }]);
  refresh();
}

export async function toggleItemAction(f: FormData) {
  await requireUser();
  await shop.setItemChecked("ui", int(f, "id")!, str(f, "checked") !== "1");
  refresh();
}

export async function removeItemAction(f: FormData) {
  await requireUser();
  await shop.removeItem("ui", int(f, "id")!);
  refresh();
}

export async function moveItemAction(f: FormData) {
  await requireUser();
  await shop.moveItem("ui", int(f, "id")!, str(f, "dir") === "up" ? -1 : 1);
  refresh();
}

export async function clearCheckedAction(f: FormData) {
  await requireUser();
  await shop.clearChecked("ui", int(f, "listId")!);
  refresh();
}
