import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as bank from "./bank";
import * as fin from "./finance";
import * as kn from "./knowledge";
import * as nut from "./nutrition";
import * as svc from "./services";
import * as shop from "./shopping";
import { berlinDay, parseDateInput, RECURRENCE, toBerlinIso } from "./time";

const ser = (v: unknown): unknown => {
  if (v instanceof Date) return toBerlinIso(v);
  if (Array.isArray(v)) return v.map(ser);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase()), ser(x)]));
  return v;
};

const itemOut = (i: { id: number; name: string; quantity: number | null; unit: string | null; checked: boolean }) => ({
  id: i.id,
  name: i.name,
  quantity: i.quantity,
  unit: i.unit,
  checked: i.checked,
});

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
    {
      instructions:
        "Lasses Life Dashboard: Aufgaben, Projekte, Termine, Erinnerungen, Ziele, Ernährung (Lean Bulk: Mahlzeiten-Log, Rezepte, Makroziele, Gewicht) Einkaufslisten, Finanzen (Monatsplan mit Budgets in Prozent, Kontoumsätze, Spartöpfe) und eine Wissensdatenbank (Notizen und Dateien, durchsuchbar mit knowledge_search). Zeitzone Europe/Berlin. Nährwerte von Lebensmitteln gelten je 100 g. Für Fragen wie „was steht heute an“ zuerst today_overview.",
    },
  );
  const actor = "mcp" as const;

  server.registerTool(
    "today_overview",
    {
      description:
        "Überblick für heute: Termine, heute fällige und überfällige Aufgaben, Ernährungsstand (gegessen, Rest bis Ziel, Protein-Streak, Vorschläge) die aktuelle Einkaufsliste mit offenen Artikeln und Dokumente, die in 30 Tagen ablaufen.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const [overview, card, list, expiring] = await Promise.all([svc.todayOverview(), nut.todayCard(), shop.latestList(), kn.expiringFiles(30)]);
      return ok({
        ...overview,
        nutrition: {
          totals: card.day.totals,
          target: card.day.target,
          remaining: card.day.remaining,
          protein_streak_days: card.streak,
          suggestions: card.suggestions,
          training: card.training.map((e) => e.title),
          weight: card.weight,
        },
        expiring_documents: expiring.map((f) => ({ id: f.id, name: f.name, expires_at: f.expiresAt })),
        shopping_list: list && { id: list.id, name: list.name, open: list.open, open_items: list.items.filter((i) => !i.checked).map(itemOut) },
      });
    },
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

  // Ernährung

  const slot = z.enum(nut.SLOTS).describe("breakfast = Frühstück, lunch = Mittag, dinner = Abend, snack = Snack");
  const dayStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD (Berliner Datum)");
  const grams = z.number().positive().max(10_000);

  server.registerTool(
    "food_search",
    {
      description:
        "Lebensmittel suchen: zuerst in der eigenen Datenbank (local, mit id zum Loggen), dann bei Open Food Facts (online, per Name oder Barcode). Online-Treffer haben noch keine id: zum Verwenden food_create mit ihrem barcode aufrufen.",
      inputSchema: {
        query: z.string().min(1).describe("Name, Marke oder Barcode (EAN, 8–14 Ziffern)"),
        online: z.boolean().optional().describe("Open Food Facts mit durchsuchen (Standard: true)"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (a) => ok(await nut.searchFoods(a.query, { online: a.online })),
  );

  server.registerTool(
    "food_create",
    {
      description:
        "Lebensmittel anlegen. Entweder nur barcode angeben (wird mit Nährwerten von Open Food Facts übernommen; existiert der Barcode schon, kommt das vorhandene zurück) oder name + Nährwerte je 100 g manuell.",
      inputSchema: {
        barcode: z.string().regex(/^\d{8,14}$/).optional(),
        name: z.string().min(1).optional(),
        brand: z.string().nullish(),
        kcal: z.number().min(0).optional().describe("kcal je 100 g"),
        protein: z.number().min(0).optional().describe("g je 100 g"),
        fat: z.number().min(0).optional().describe("g je 100 g"),
        carbs: z.number().min(0).optional().describe("g je 100 g"),
        portion_g: z.number().positive().nullish().describe("übliche Portion in g, z. B. 1 Banane = 120"),
      },
    },
    async (a) => {
      if (a.barcode && !a.name) return ok(await nut.importOffFood(actor, a.barcode));
      if (!a.name || a.kcal == null) throw new Error("Für ein manuelles Lebensmittel sind name und kcal nötig (oder nur barcode).");
      return ok(
        await nut.createFood(actor, {
          name: a.name,
          brand: a.brand,
          kcal: a.kcal,
          protein: a.protein ?? 0,
          fat: a.fat ?? 0,
          carbs: a.carbs ?? 0,
          portionG: a.portion_g,
          barcode: a.barcode,
        }),
      );
    },
  );

  server.registerTool(
    "meal_log",
    {
      description:
        "Mahlzeit loggen. Drei Varianten: food_id (+ grams, Standard ist die hinterlegte Portion), recipe_id (+ servings, Standard 1) oder Schnell-Eintrag mit label + kcal (+ optional protein/fat/carbs, absolute Werte). Nährwerte werden beim Loggen fest gespeichert.",
      inputSchema: {
        slot,
        food_id: z.number().int().optional(),
        grams: grams.optional(),
        recipe_id: z.number().int().optional(),
        servings: z.number().positive().max(20).optional(),
        label: z.string().optional(),
        kcal: z.number().min(0).optional(),
        protein: z.number().min(0).optional(),
        fat: z.number().min(0).optional(),
        carbs: z.number().min(0).optional(),
        eaten_at: dateStr.optional().describe("Standard: jetzt"),
      },
    },
    async ({ eaten_at, food_id, recipe_id, ...a }) =>
      ok(await nut.logMeal(actor, { ...a, foodId: food_id, recipeId: recipe_id, eatenAt: eaten_at ? parseDateInput(eaten_at) : undefined })),
  );

  server.registerTool(
    "meal_log_delete",
    { description: "Geloggten Eintrag löschen (id aus nutrition_day).", inputSchema: { id: z.number().int() }, annotations: { destructiveHint: true } },
    async ({ id }) => ok({ deleted: await nut.deleteMealLog(actor, id) }),
  );

  server.registerTool(
    "nutrition_day",
    {
      description: "Ernährung eines Tages: Einträge nach Mahlzeit, Summen, Ziele, Rest bis zum Ziel. Standard: heute.",
      inputSchema: { date: dayStr.optional() },
      annotations: { readOnlyHint: true },
    },
    async (a) => {
      const d = await nut.nutritionDay(a.date);
      return ok({ date: d.date, target: d.target, totals: d.totals, remaining: d.remaining, by_slot: d.bySlot });
    },
  );

  server.registerTool(
    "nutrition_target_set",
    {
      description:
        "Tagesziele für kcal und Makros setzen (gelten ab valid_from, Standard heute; nicht übergebene Werte bleiben). Optional auch den Gewichtsplan: Start, Ziel und geplantes Tempo.",
      inputSchema: {
        kcal: z.number().positive().optional(),
        protein: z.number().min(0).optional(),
        fat: z.number().min(0).optional(),
        carbs: z.number().min(0).optional(),
        valid_from: dayStr.optional(),
        weight_start_kg: z.number().positive().optional(),
        weight_start_date: dayStr.optional(),
        weight_goal_kg: z.number().positive().optional(),
        weight_rate_kg_per_month: z.number().optional(),
      },
    },
    async (a) => {
      const res: Record<string, unknown> = {};
      if (a.kcal != null || a.protein != null || a.fat != null || a.carbs != null) {
        const cur = await nut.getTarget();
        res.target = await nut.setTarget(actor, {
          kcal: a.kcal ?? cur.kcal,
          protein: a.protein ?? cur.protein,
          fat: a.fat ?? cur.fat,
          carbs: a.carbs ?? cur.carbs,
          validFrom: a.valid_from,
        });
      }
      const plan = { startKg: a.weight_start_kg, startDate: a.weight_start_date, goalKg: a.weight_goal_kg, rateKgPerMonth: a.weight_rate_kg_per_month };
      if (Object.values(plan).some((v) => v != null)) {
        res.weight_plan = await nut.setWeightPlan(actor, Object.fromEntries(Object.entries(plan).filter(([, v]) => v != null)));
      }
      return ok(res);
    },
  );

  const recipeItemsSchema = z.array(z.object({ food_id: z.number().int(), grams })).describe("Zutaten mit Menge in g (für das ganze Rezept)");
  const toItems = (items: { food_id: number; grams: number }[]) => items.map((i) => ({ foodId: i.food_id, grams: i.grams }));

  server.registerTool(
    "recipe_create",
    {
      description: "Rezept anlegen. Zutaten sind Lebensmittel-ids (food_search/food_create) mit Gramm für das ganze Rezept; servings = Anzahl Portionen.",
      inputSchema: { name: z.string().min(1), servings: z.number().positive().optional(), notes: z.string().nullish(), items: recipeItemsSchema },
    },
    async (a) => ok(await nut.createRecipe(actor, { name: a.name, servings: a.servings, notes: a.notes, items: toItems(a.items) })),
  );

  server.registerTool(
    "recipe_update",
    {
      description: "Rezept ändern. items ersetzt alle Zutaten. delete=true löscht das Rezept.",
      inputSchema: {
        id: z.number().int(),
        name: z.string().min(1).optional(),
        servings: z.number().positive().optional(),
        notes: z.string().nullish(),
        items: recipeItemsSchema.optional(),
        delete: z.boolean().optional(),
      },
    },
    async ({ id, delete: del, items, ...a }) => {
      if (del) {
        await nut.deleteRecipe(actor, id);
        return ok({ deleted: id });
      }
      return ok(await nut.updateRecipe(actor, id, { ...a, items: items && toItems(items) }));
    },
  );

  server.registerTool(
    "recipe_list",
    { description: "Alle Rezepte mit Nährwerten pro Portion.", inputSchema: {}, annotations: { readOnlyHint: true } },
    async () => ok(await nut.listRecipes()),
  );

  server.registerTool(
    "recipe_get",
    {
      description: "Rezept mit Zutaten und Nährwerten. Mit servings werden Mengen und Nährwerte auf diese Portionenzahl umgerechnet (Feld scaled).",
      inputSchema: { id: z.number().int(), servings: z.number().positive().max(50).optional() },
      annotations: { readOnlyHint: true },
    },
    async (a) => {
      const r = await nut.getRecipe(a.id, a.servings);
      if (!r) throw new Error("Rezept nicht gefunden");
      return ok(r);
    },
  );

  server.registerTool(
    "weight_log",
    { description: "Körpergewicht eintragen (ein Wert pro Tag, überschreibt).", inputSchema: { kg: z.number().min(30).max(250), date: dayStr.optional() } },
    async (a) => ok(await nut.logWeight(actor, a)),
  );

  server.registerTool(
    "weight_history",
    {
      description: "Gewichtsverlauf mit Plan-Soll je Tag, Abweichung zum Plan, Tempo der letzten Wochen (kg/Monat) und Fortschritt zum Zielgewicht.",
      inputSchema: { days: z.number().int().min(7).max(730).optional().describe("Standard: 180") },
      annotations: { readOnlyHint: true },
    },
    async (a) => ok(await nut.weightHistory(a.days)),
  );

  // Einkaufslisten

  const itemSchema = z.object({
    name: z.string().min(1),
    quantity: z.number().positive().nullish(),
    unit: z.string().nullish().describe('z. B. "g", "Stück", "Pack"'),
  });

  server.registerTool(
    "shopping_list_create",
    {
      description: "Neue Einkaufsliste anlegen, optional gleich mit Artikeln. Sie wird damit zur aktuellen Liste.",
      inputSchema: { name: z.string().min(1), items: z.array(itemSchema).optional() },
    },
    async (a) => {
      const list = await shop.createList(actor, a.name);
      if (a.items?.length) await shop.addItems(actor, list.id, a.items);
      return ok(await shop.getList(list.id));
    },
  );

  server.registerTool(
    "shopping_list_list",
    {
      description: "Einkaufslisten mit Anzahl offener Artikel, zuletzt bearbeitete zuerst (die erste ist die aktuelle).",
      inputSchema: { archived: z.boolean().optional().describe("true zeigt archivierte Listen") },
      annotations: { readOnlyHint: true },
    },
    async (a) => ok(await shop.listLists({ archived: a.archived })),
  );

  server.registerTool(
    "shopping_list_get",
    {
      description: "Einkaufsliste mit allen Artikeln (offene zuerst). Ohne id: die aktuelle Liste.",
      inputSchema: { id: z.number().int().optional() },
      annotations: { readOnlyHint: true },
    },
    async (a) => ok((a.id ? await shop.getList(a.id) : await shop.latestList()) ?? { message: "Keine Einkaufsliste vorhanden." }),
  );

  server.registerTool(
    "shopping_list_update",
    {
      description: "Einkaufsliste umbenennen, archivieren/wiederherstellen, abgehakte Artikel entfernen (clear_checked) oder löschen (delete=true).",
      inputSchema: {
        id: z.number().int(),
        name: z.string().min(1).optional(),
        archived: z.boolean().optional(),
        clear_checked: z.boolean().optional(),
        delete: z.boolean().optional(),
      },
    },
    async ({ id, delete: del, clear_checked, ...patch }) => {
      if (del) {
        await shop.deleteList(actor, id);
        return ok({ deleted: id });
      }
      if (clear_checked) await shop.clearChecked(actor, id);
      if (patch.name !== undefined || patch.archived !== undefined) await shop.updateList(actor, id, patch);
      return ok(await shop.getList(id));
    },
  );

  server.registerTool(
    "shopping_item_add",
    {
      description:
        "Einen oder mehrere Artikel hinzufügen. Ohne list_id auf die aktuelle Liste (gibt es keine, wird eine angelegt). Gleiche offene Artikel mit derselben Einheit werden zusammengefasst.",
      inputSchema: { list_id: z.number().int().optional(), items: z.array(itemSchema).min(1) },
    },
    async (a) => {
      const res = await shop.addItems(actor, a.list_id, a.items);
      return ok(await shop.getList(res.listId));
    },
  );

  server.registerTool(
    "shopping_item_check",
    {
      description: "Artikel abhaken (checked=true, Standard) oder wieder öffnen (checked=false).",
      inputSchema: { id: z.number().int(), checked: z.boolean().optional() },
    },
    async (a) => ok(itemOut(await shop.setItemChecked(actor, a.id, a.checked ?? true))),
  );

  server.registerTool(
    "shopping_item_remove",
    { description: "Artikel von der Liste löschen.", inputSchema: { id: z.number().int() }, annotations: { destructiveHint: true } },
    async (a) => ok({ deleted: itemOut(await shop.removeItem(actor, a.id)) }),
  );

  server.registerTool(
    "recipe_to_shopping_list",
    {
      description: "Zutaten eines Rezepts (umgerechnet auf servings Portionen) auf eine Einkaufsliste setzen. Ohne list_id: aktuelle Liste.",
      inputSchema: { recipe_id: z.number().int(), servings: z.number().positive().max(50).optional(), list_id: z.number().int().optional() },
    },
    async (a) => {
      const res = await shop.recipeToShoppingList(actor, a.recipe_id, a.servings, a.list_id);
      return ok({ recipe: res.recipe, servings: res.servings, list: await shop.getList(res.listId) });
    },
  );

  // Wissen

  const tagList = z.array(z.string()).describe("Tags, klein geschrieben, ohne #");
  const kFilter = {
    tag: z.string().optional(),
    folder: z.string().optional(),
    goal_id: z.number().int().optional(),
  };

  server.registerTool(
    "knowledge_add",
    {
      description: "Notiz in der Wissensdatenbank anlegen (Markdown). Wird automatisch für die Suche indexiert.",
      inputSchema: {
        title: z.string().min(1),
        body: z.string().describe("Inhalt in Markdown"),
        tags: tagList.optional(),
        folder: z.string().nullish().describe("Ordner, z. B. Uni, Finanzen, Gesundheit"),
        goal_id: z.number().int().nullish(),
        source: z.string().nullish().describe("Herkunft, z. B. URL"),
      },
    },
    async (a) => ok(await kn.createNote(actor, { title: a.title, body: a.body, tags: a.tags, folder: a.folder, goalId: a.goal_id, source: a.source })),
  );

  server.registerTool(
    "knowledge_search",
    {
      description:
        "Wissensdatenbank durchsuchen (Notizen und Dateiinhalte). Hybrid: Volltext (deutsch) plus semantische Vektorsuche, sobald Mistral eingerichtet ist (Feld mode). Liefert Treffer mit type, id, Titel und Ausschnitt; Details mit knowledge_get bzw. file_get.",
      inputSchema: { query: z.string().min(1), type: z.enum(["note", "file"]).optional(), ...kFilter, limit: z.number().int().min(1).max(30).optional() },
      annotations: { readOnlyHint: true },
    },
    async (a) => ok(await kn.searchKnowledge(a.query, { type: a.type, tag: a.tag, folder: a.folder, goalId: a.goal_id, limit: a.limit })),
  );

  server.registerTool(
    "knowledge_get",
    { description: "Notiz vollständig lesen.", inputSchema: { id: z.number().int() }, annotations: { readOnlyHint: true } },
    async ({ id }) => {
      const note = await kn.getNote(id);
      if (!note) throw new Error("Notiz nicht gefunden");
      return ok(note);
    },
  );

  server.registerTool(
    "knowledge_list",
    { description: "Notizen auflisten (neueste zuerst), optional gefiltert.", inputSchema: { ...kFilter, limit: z.number().int().min(1).max(200).optional() }, annotations: { readOnlyHint: true } },
    async (a) => ok(await kn.listNotes({ tag: a.tag, folder: a.folder, goalId: a.goal_id, limit: a.limit })),
  );

  server.registerTool(
    "knowledge_update",
    {
      description: "Notiz ändern. Nur übergebene Felder werden geändert; tags ersetzt die Tag-Liste.",
      inputSchema: {
        id: z.number().int(),
        title: z.string().min(1).optional(),
        body: z.string().optional(),
        tags: tagList.optional(),
        folder: z.string().nullish(),
        goal_id: z.number().int().nullish(),
        source: z.string().nullish(),
      },
    },
    async ({ id, goal_id, ...a }) => ok(await kn.updateNote(actor, id, { ...a, goalId: goal_id })),
  );

  server.registerTool(
    "knowledge_delete",
    { description: "Notiz löschen.", inputSchema: { id: z.number().int() }, annotations: { destructiveHint: true } },
    async ({ id }) => {
      await kn.deleteNote(actor, id);
      return ok({ deleted: id });
    },
  );

  server.registerTool(
    "file_list",
    { description: "Dateien auflisten (neueste zuerst), optional gefiltert.", inputSchema: { ...kFilter, limit: z.number().int().min(1).max(200).optional() }, annotations: { readOnlyHint: true } },
    async (a) => ok(await kn.listFiles({ tag: a.tag, folder: a.folder, goalId: a.goal_id, limit: a.limit })),
  );

  server.registerTool(
    "file_get",
    {
      description: "Metadaten einer Datei und ihren extrahierten Text (PDF/DOCX/Text direkt, Bilder und Scans per OCR, sobald Mistral eingerichtet ist).",
      inputSchema: { id: z.number().int(), max_chars: z.number().int().min(500).max(200_000).optional().describe("Standard 30000") },
      annotations: { readOnlyHint: true },
    },
    async ({ id, max_chars }) => {
      const f = await kn.getFile(id);
      if (!f) throw new Error("Datei nicht gefunden");
      const { text, ...rest } = f;
      const meta = { ...rest, path: undefined };
      const limit = max_chars ?? 30_000;
      return ok({ ...meta, text: text ? text.slice(0, limit) : null, text_truncated: (text?.length ?? 0) > limit, text_length: text?.length ?? 0 });
    },
  );

  server.registerTool(
    "file_upload_link",
    {
      description:
        "Kurzlebigen Einmal-Link zum Hochladen einer Datei erzeugen (ohne Login nutzbar, verfällt nach dem ersten Upload). Den Link dem Nutzer geben; danach mit file_list prüfen.",
      inputSchema: { folder: z.string().optional(), tags: tagList.optional(), minutes: z.number().int().min(5).max(1440).optional().describe("Gültigkeit, Standard 30") },
    },
    async (a) => {
      const { token, expiresAt } = await kn.createUploadLink(actor, a);
      return ok({ url: `${process.env.PUBLIC_URL ?? ""}/upload/${token}`, expires_at: expiresAt });
    },
  );

  server.registerTool(
    "file_set_expiry",
    {
      description: "Ablaufdatum einer Datei setzen (z. B. Ausweis, Versicherung). 30 Tage vorher kommt eine Telegram-Erinnerung. null entfernt es.",
      inputSchema: { id: z.number().int(), expires_at: dayStr.nullable() },
    },
    async (a) => ok(await kn.updateFile(actor, a.id, { expiresAt: a.expires_at })),
  );

  // Finanzen

  const monthStr = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).describe('Monat als "YYYY-MM", Standard aktueller Monat');

  server.registerTool(
    "finance_overview",
    {
      description:
        "Finanzen eines Monats: Einnahmen und Ausgaben (Ist), jedes Budget mit Plan und Ist, Spartöpfe, Kontostand, Anzahl unkategorisierter Umsätze. Beträge in Euro.",
      inputSchema: { month: monthStr.optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ month }) => {
      const [o, p] = await Promise.all([fin.monthOverview(month), fin.pots()]);
      return ok({
        month: o.month,
        inflow: o.inflow,
        outflow: o.outflow,
        saved: o.savedActual,
        balance: o.balance,
        uncategorized: o.uncategorized,
        incomes: o.incomes.map((i) => ({ name: i.name, planned: i.amount, actual: i.actual })),
        budgets: o.budgets.map((b) => ({ name: b.name, kind: b.kind, planned: b.monthly, actual: b.actual })),
        outside_plan: o.other,
        pots: p,
      });
    },
  );

  server.registerTool(
    "finance_plan",
    {
      description:
        "Monatsplan: Einkommen (netto) und Budgets. Budgets haben mode percent (Prozent vom Monatseinkommen) oder fixed (Euro); monthly ist der daraus berechnete Betrag. kind saving = Spartopf.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => ok(await fin.getPlan()),
  );

  server.registerTool(
    "finance_income_set",
    {
      description: "Einkommensquelle anlegen oder ändern (nach Name). Der Name ist zugleich die Kategorie passender Eingänge. Prozent-Budgets skalieren automatisch mit.",
      inputSchema: { name: z.string(), amount: z.number().describe("Netto pro Monat in Euro"), note: z.string().nullish(), active: z.boolean().optional() },
    },
    async (a) => ok(await fin.upsertIncome(actor, a)),
  );

  server.registerTool(
    "finance_budget_set",
    {
      description: "Budget oder Spartopf anlegen oder ändern (nach Name).",
      inputSchema: {
        name: z.string(),
        kind: z.enum(["expense", "saving"]).optional(),
        mode: z.enum(["percent", "fixed"]).describe("percent = Prozent vom Monatseinkommen, fixed = Euro"),
        value: z.number().min(0),
        target: z.number().nullish().describe("Sparziel in Euro (nur saving)"),
        start_balance: z.number().optional().describe("schon vorhandener Stand des Topfs"),
        note: z.string().nullish(),
      },
    },
    async (a) => ok(await fin.upsertBudget(actor, { name: a.name, kind: a.kind, mode: a.mode, value: a.value, target: a.target, startBalance: a.start_balance, note: a.note })),
  );

  server.registerTool(
    "finance_transactions",
    {
      description: "Kontoumsätze (neueste zuerst). Ausgaben sind negativ. category \"-\" liefert unkategorisierte.",
      inputSchema: { month: monthStr.optional(), category: z.string().optional(), query: z.string().optional(), limit: z.number().int().min(1).max(500).optional() },
      annotations: { readOnlyHint: true },
    },
    async (a) => {
      const rows = await fin.listTransactions({ month: a.month, category: a.category === "-" ? null : a.category, q: a.query, limit: a.limit ?? 100 });
      return ok(rows.map((r) => ({ ...r, hash: undefined })));
    },
  );

  server.registerTool(
    "finance_categorize",
    {
      description:
        "Kategorie eines Umsatzes setzen (Name eines Budgets, einer Einkommensquelle oder \"PayPal (unklar)\", \"Umbuchung\", \"Sonstige Einnahmen\"). Mit learn (Standard) gilt sie künftig für dieselbe Gegenseite.",
      inputSchema: { id: z.number().int(), category: z.string().nullable(), learn: z.boolean().optional() },
    },
    async (a) => ok(await fin.setCategory(actor, a.id, a.category, a.learn ?? true)),
  );

  server.registerTool(
    "finance_bank_sync",
    { description: "Neue Umsätze von der verbundenen Bank abrufen (falls verbunden).", inputSchema: {} },
    async () => ok(await bank.syncBank(actor)),
  );

  return server;
}
