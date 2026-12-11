// Einkaufslisten. Jede Änderung an Artikeln setzt updated_at der Liste, die zuletzt bearbeitete ist die „aktuelle“.
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { shoppingItems, shoppingLists } from "@/db/schema";
import { getRecipe } from "./nutrition";
import { type Actor, audit, one } from "./services";

type Item = typeof shoppingItems.$inferSelect;
export type ItemInput = { name: string; quantity?: number | null; unit?: string | null; foodId?: number | null };

const touch = (listId: number) => db.update(shoppingLists).set({ updatedAt: new Date() }).where(eq(shoppingLists.id, listId));
const itemOrder = [asc(shoppingItems.checked), asc(shoppingItems.position), asc(shoppingItems.id)];

export async function createList(actor: Actor, name: string) {
  const [list] = await db.insert(shoppingLists).values({ name: name.trim() || "Einkaufsliste" }).returning();
  await audit(actor, "create", "shopping_list", list.id, { name: list.name });
  return list;
}

export async function listLists(opts: { archived?: boolean } = {}) {
  return db
    .select({
      id: shoppingLists.id,
      name: shoppingLists.name,
      archived: shoppingLists.archived,
      createdAt: shoppingLists.createdAt,
      updatedAt: shoppingLists.updatedAt,
      open: sql<number>`count(${shoppingItems.id}) filter (where not ${shoppingItems.checked})`.mapWith(Number),
      total: sql<number>`count(${shoppingItems.id})`.mapWith(Number),
    })
    .from(shoppingLists)
    .leftJoin(shoppingItems, eq(shoppingItems.listId, shoppingLists.id))
    .where(eq(shoppingLists.archived, opts.archived ?? false))
    .groupBy(shoppingLists.id)
    .orderBy(desc(shoppingLists.updatedAt));
}

/** Liste mit Artikeln, offene zuerst (in ihrer Reihenfolge), abgehakte unten. */
export async function getList(id: number) {
  const list = (await db.select().from(shoppingLists).where(eq(shoppingLists.id, id)))[0];
  if (!list) return null;
  const items = await db.select().from(shoppingItems).where(eq(shoppingItems.listId, id)).orderBy(...itemOrder);
  return { ...list, items, open: items.filter((i) => !i.checked).length };
}

/** Die zuletzt bearbeitete, nicht archivierte Liste. */
export async function latestList() {
  const [row] = await db.select({ id: shoppingLists.id }).from(shoppingLists).where(eq(shoppingLists.archived, false)).orderBy(desc(shoppingLists.updatedAt)).limit(1);
  return row ? getList(row.id) : null;
}

export async function updateList(actor: Actor, id: number, patch: { name?: string; archived?: boolean }) {
  const list = one(await db.update(shoppingLists).set({ ...patch, updatedAt: new Date() }).where(eq(shoppingLists.id, id)).returning(), "Liste");
  await audit(actor, "update", "shopping_list", id, patch);
  return list;
}

export async function deleteList(actor: Actor, id: number) {
  const list = one(await db.delete(shoppingLists).where(eq(shoppingLists.id, id)).returning(), "Liste");
  await audit(actor, "delete", "shopping_list", id, { name: list.name });
}

async function resolveList(actor: Actor, listId?: number | null) {
  if (listId) {
    const list = (await db.select().from(shoppingLists).where(eq(shoppingLists.id, listId)))[0];
    if (!list) throw new Error("Liste nicht gefunden");
    return list.id;
  }
  return (await latestList())?.id ?? (await createList(actor, "Einkaufsliste")).id;
}

const sameItem = (a: Item, b: ItemInput) =>
  !a.checked && ((b.foodId && a.foodId === b.foodId) || a.name.toLowerCase() === b.name.trim().toLowerCase()) && (a.unit ?? "") === (b.unit ?? "");

/**
 * Artikel hinzufügen. Ohne listId landen sie auf der aktuellen Liste (gibt es keine, wird eine angelegt).
 * Ein gleicher offener Artikel mit derselben Einheit wird zusammengefasst (Mengen addiert).
 */
export async function addItems(actor: Actor, listId: number | null | undefined, items: ItemInput[]) {
  const id = await resolveList(actor, listId);
  const existing = await db.select().from(shoppingItems).where(eq(shoppingItems.listId, id));
  let pos = existing.reduce((m, i) => Math.max(m, i.position), 0);
  const result: Item[] = [];
  for (const input of items) {
    const name = input.name.trim();
    if (!name) continue;
    const match = existing.find((e) => sameItem(e, input));
    if (match) {
      const quantity = match.quantity != null && input.quantity != null ? match.quantity + input.quantity : (match.quantity ?? input.quantity ?? null);
      const [row] = await db.update(shoppingItems).set({ quantity }).where(eq(shoppingItems.id, match.id)).returning();
      Object.assign(match, row);
      result.push(row);
    } else {
      const [row] = await db
        .insert(shoppingItems)
        .values({ listId: id, name, quantity: input.quantity ?? null, unit: input.unit?.trim() || null, foodId: input.foodId ?? null, position: ++pos })
        .returning();
      existing.push(row);
      result.push(row);
    }
  }
  await touch(id);
  await audit(actor, "add_items", "shopping_list", id, items);
  return { listId: id, items: result };
}

async function itemOrThrow(id: number) {
  return one(await db.select().from(shoppingItems).where(eq(shoppingItems.id, id)), "Artikel");
}

export async function updateItem(actor: Actor, id: number, patch: { name?: string; quantity?: number | null; unit?: string | null; checked?: boolean }) {
  const item = one(await db.update(shoppingItems).set(patch).where(eq(shoppingItems.id, id)).returning(), "Artikel");
  await touch(item.listId);
  await audit(actor, "update", "shopping_item", id, patch);
  return item;
}

export const setItemChecked = (actor: Actor, id: number, checked: boolean) => updateItem(actor, id, { checked });

export async function removeItem(actor: Actor, id: number) {
  const item = one(await db.delete(shoppingItems).where(eq(shoppingItems.id, id)).returning(), "Artikel");
  await touch(item.listId);
  await audit(actor, "delete", "shopping_item", id, { name: item.name });
  return item;
}

/** Offenen Artikel eine Stelle nach oben (-1) oder unten (+1) schieben. */
export async function moveItem(actor: Actor, id: number, dir: -1 | 1) {
  const item = await itemOrThrow(id);
  const open = await db
    .select()
    .from(shoppingItems)
    .where(and(eq(shoppingItems.listId, item.listId), eq(shoppingItems.checked, false)))
    .orderBy(...itemOrder);
  const i = open.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= open.length) return;
  [open[i], open[j]] = [open[j], open[i]];
  await db.transaction(async (tx) => {
    for (const [k, x] of open.entries()) await tx.update(shoppingItems).set({ position: k + 1 }).where(eq(shoppingItems.id, x.id));
  });
  await touch(item.listId);
  await audit(actor, "move", "shopping_item", id, { dir });
}

export async function clearChecked(actor: Actor, listId: number) {
  const removed = await db.delete(shoppingItems).where(and(eq(shoppingItems.listId, listId), eq(shoppingItems.checked, true))).returning();
  await touch(listId);
  await audit(actor, "clear_checked", "shopping_list", listId, { removed: removed.length });
  return removed.length;
}

/** Zutaten eines Rezepts (skaliert auf `servings`) auf eine Liste setzen, gleiche Zutaten werden addiert. */
export async function recipeToShoppingList(actor: Actor, recipeId: number, servings?: number, listId?: number | null) {
  const recipe = await getRecipe(recipeId, servings);
  if (!recipe) throw new Error("Rezept nicht gefunden");
  const res = await addItems(
    actor,
    listId,
    recipe.scaled.items.map((i) => ({ name: i.name, quantity: i.grams, unit: "g", foodId: i.foodId })),
  );
  return { ...res, recipe: recipe.name, servings: recipe.scaled.servings };
}
