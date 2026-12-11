// Globale Suche (Cmd+K): Aufgaben, Termine, Rezepte, Notizen und Dateien.
import { and, desc, ilike, ne } from "drizzle-orm";
import { db } from "@/db";
import { events, recipes, tasks } from "@/db/schema";
import { searchKnowledge } from "./knowledge";

export type GlobalHit = { kind: "task" | "event" | "recipe" | "note" | "file"; id: number; title: string; sub?: string; href: string };

export async function globalSearch(q: string): Promise<GlobalHit[]> {
  const query = q.trim();
  if (query.length < 2) return [];
  const like = `%${query}%`;
  const [ts, es, rs, kn] = await Promise.all([
    db.select({ id: tasks.id, title: tasks.title, status: tasks.status }).from(tasks).where(and(ilike(tasks.title, like), ne(tasks.status, "cancelled"))).orderBy(desc(tasks.updatedAt)).limit(6),
    db.select({ id: events.id, title: events.title, startsAt: events.startsAt }).from(events).where(ilike(events.title, like)).orderBy(desc(events.startsAt)).limit(6),
    db.select({ id: recipes.id, name: recipes.name }).from(recipes).where(ilike(recipes.name, like)).limit(6),
    searchKnowledge(query, { limit: 8 }).catch(() => ({ hits: [] })),
  ]);
  const day = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Berlin" });
  return [
    ...ts.map((t) => ({ kind: "task" as const, id: t.id, title: t.title, sub: t.status === "done" ? "erledigt" : "offen", href: `/aufgaben/${t.id}` })),
    ...es.map((e) => ({ kind: "event" as const, id: e.id, title: e.title, sub: day.format(e.startsAt), href: `/kalender/${e.id}` })),
    ...rs.map((r) => ({ kind: "recipe" as const, id: r.id, title: r.name, href: `/essen/rezepte/${r.id}` })),
    ...kn.hits.map((h) => ({ kind: h.type, id: h.id, title: h.title, sub: h.snippet.slice(0, 90), href: h.type === "note" ? `/wissen/notiz/${h.id}` : `/wissen/datei/${h.id}` })),
  ];
}
