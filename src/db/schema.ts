import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, customType, date, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, vector } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  username: text().notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  totpSecret: text("totp_secret").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    ip: text().notNull(),
    username: text().notNull(),
    success: boolean().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("login_attempts_ip_idx").on(t.ip, t.createdAt),
    index("login_attempts_username_idx").on(t.username, t.createdAt),
  ],
);

const ts = (name: string) => timestamp(name, { withTimezone: true });
const created = () => ts("created_at").notNull().defaultNow();

export const goals = pgTable("goals", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  title: text().notNull(),
  description: text(),
  status: text().notNull().default("active"), // active | done | archived
  targetDate: date("target_date"),
  createdAt: created(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const projects = pgTable("projects", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull(),
  description: text(),
  goalId: integer("goal_id").references(() => goals.id, { onDelete: "set null" }),
  archivedAt: ts("archived_at"),
  createdAt: created(),
});

export const tasks = pgTable(
  "tasks",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    title: text().notNull(),
    notes: text(),
    projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
    parentTaskId: integer("parent_task_id").references((): AnyPgColumn => tasks.id, { onDelete: "cascade" }),
    goalId: integer("goal_id").references(() => goals.id, { onDelete: "set null" }),
    priority: integer().notNull().default(0), // 0 keine, 1 niedrig, 2 mittel, 3 hoch
    dueAt: ts("due_at"),
    recurrenceRule: text("recurrence_rule"), // daily | weekdays | weekly | monthly | yearly
    status: text().notNull().default("open"), // open | done | cancelled
    completedAt: ts("completed_at"),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("tasks_status_due_idx").on(t.status, t.dueAt), index("tasks_project_idx").on(t.projectId)],
);

export const events = pgTable(
  "events",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    title: text().notNull(),
    startsAt: ts("starts_at").notNull(),
    endsAt: ts("ends_at"),
    allDay: boolean("all_day").notNull().default(false),
    location: text(),
    notes: text(),
    goalId: integer("goal_id").references(() => goals.id, { onDelete: "set null" }),
    taskId: integer("task_id").references(() => tasks.id, { onDelete: "set null" }),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("events_starts_idx").on(t.startsAt)],
);

export const reminders = pgTable(
  "reminders",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    targetType: text("target_type").notNull(), // task | event | custom
    targetId: integer("target_id"),
    message: text(),
    remindAt: ts("remind_at").notNull(),
    sentAt: ts("sent_at"),
    createdAt: created(),
  },
  (t) => [index("reminders_due_idx").on(t.sentAt, t.remindAt)],
);

export const notifications = pgTable("notifications", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  channel: text().notNull(), // telegram
  kind: text().notNull(), // reminder | briefing | overdue | test
  body: text().notNull(),
  scheduledAt: ts("scheduled_at").notNull().defaultNow(),
  sentAt: ts("sent_at"),
  status: text().notNull().default("pending"), // pending | sent | failed | skipped
  error: text(),
});

export const auditLog = pgTable("audit_log", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  actor: text().notNull(), // ui | mcp | system
  action: text().notNull(),
  entity: text().notNull(),
  entityId: integer("entity_id"),
  payload: jsonb(),
  at: ts("at").notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  key: text().primaryKey(),
  value: text().notNull(),
});

export const oauthClients = pgTable("oauth_clients", {
  clientId: text("client_id").primaryKey(),
  clientName: text("client_name"),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  createdAt: created(),
});

export const oauthCodes = pgTable("oauth_codes", {
  codeHash: text("code_hash").primaryKey(),
  clientId: text("client_id").notNull(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  resource: text(),
  scope: text(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
});

export const apiTokens = pgTable(
  "api_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    kind: text().notNull(), // access | refresh | static
    name: text(),
    clientId: text("client_id"),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scope: text(),
    expiresAt: ts("expires_at"),
    revokedAt: ts("revoked_at"),
    lastUsedAt: ts("last_used_at"),
    createdAt: created(),
  },
  (t) => [index("api_tokens_client_idx").on(t.clientId)],
);

// Ernährung (Nährwerte je 100 g)

const num = (name: string) => doublePrecision(name);

export const foods = pgTable(
  "foods",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    brand: text(),
    kcal: num("kcal").notNull(),
    protein: num("protein").notNull(),
    fat: num("fat").notNull(),
    carbs: num("carbs").notNull(),
    portionG: num("portion_g"), // übliche Portion, z. B. 1 Banane = 120 g
    source: text().notNull().default("manual"), // manual | openfoodfacts
    barcode: text().unique(),
    imagePath: text("image_path"), // relativ zu /app/uploads
    createdAt: created(),
  },
  (t) => [index("foods_name_idx").on(t.name)],
);

export const recipes = pgTable("recipes", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull(),
  servings: num("servings").notNull().default(1),
  totalWeightG: num("total_weight_g"),
  notes: text(),
  imagePath: text("image_path"),
  createdAt: created(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const recipeItems = pgTable(
  "recipe_items",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    foodId: integer("food_id")
      .notNull()
      .references(() => foods.id, { onDelete: "restrict" }),
    grams: num("grams").notNull(),
  },
  (t) => [index("recipe_items_recipe_idx").on(t.recipeId)],
);

export const mealLogs = pgTable(
  "meal_logs",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    eatenAt: ts("eaten_at").notNull().defaultNow(),
    slot: text().notNull(), // breakfast | lunch | dinner | snack
    foodId: integer("food_id").references(() => foods.id, { onDelete: "set null" }),
    recipeId: integer("recipe_id").references(() => recipes.id, { onDelete: "set null" }),
    grams: num("grams"),
    servings: num("servings"),
    label: text().notNull(), // Anzeigename, bleibt auch wenn Lebensmittel/Rezept gelöscht wird
    kcal: num("kcal").notNull(),
    protein: num("protein").notNull().default(0),
    fat: num("fat").notNull().default(0),
    carbs: num("carbs").notNull().default(0),
    createdAt: created(),
  },
  (t) => [index("meal_logs_eaten_idx").on(t.eatenAt)],
);

export const nutritionTargets = pgTable("nutrition_targets", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  validFrom: date("valid_from").notNull().unique(),
  kcal: num("kcal").notNull(),
  protein: num("protein").notNull(),
  fat: num("fat").notNull(),
  carbs: num("carbs").notNull(),
  createdAt: created(),
});

export const weights = pgTable("weights", {
  date: date().primaryKey(),
  kg: num("kg").notNull(),
  createdAt: created(),
});

// Einkaufslisten

export const shoppingLists = pgTable("shopping_lists", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull(),
  archived: boolean().notNull().default(false),
  createdAt: created(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const shoppingItems = pgTable(
  "shopping_items",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    listId: integer("list_id")
      .notNull()
      .references(() => shoppingLists.id, { onDelete: "cascade" }),
    name: text().notNull(),
    quantity: num("quantity"),
    unit: text(),
    checked: boolean().notNull().default(false),
    position: integer().notNull().default(0),
    foodId: integer("food_id").references(() => foods.id, { onDelete: "set null" }),
    createdAt: created(),
  },
  (t) => [index("shopping_items_list_idx").on(t.listId, t.checked, t.position)],
);

// Wissen: Notizen, Dateien und ihre Textstücke (Volltext immer, Vektor sobald ein Mistral-Key da ist)

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
const tags = () => text().array().notNull().default(sql`'{}'::text[]`);

export const notes = pgTable(
  "notes",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    title: text().notNull(),
    body: text().notNull().default(""),
    tags: tags(),
    folder: text(),
    goalId: integer("goal_id").references(() => goals.id, { onDelete: "set null" }),
    source: text(), // z. B. URL oder „Telegram“
    indexStatus: text("index_status").notNull().default("pending"), // pending | done | error
    indexError: text("index_error"),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("notes_updated_idx").on(t.updatedAt)],
);

export const files = pgTable(
  "files",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    mime: text().notNull(),
    size: integer().notNull(),
    path: text().notNull(), // relativ zu /app/uploads
    folder: text(),
    tags: tags(),
    goalId: integer("goal_id").references(() => goals.id, { onDelete: "set null" }),
    expiresAt: date("expires_at"),
    expiryRemindedAt: ts("expiry_reminded_at"),
    text: text(), // extrahierter Text
    indexStatus: text("index_status").notNull().default("pending"), // pending | done | error | none (kein Text)
    indexError: text("index_error"),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("files_expires_idx").on(t.expiresAt)],
);

export const knowledgeChunks = pgTable(
  "knowledge_chunks",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    noteId: integer("note_id").references(() => notes.id, { onDelete: "cascade" }),
    fileId: integer("file_id").references(() => files.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    text: text().notNull(),
    embedding: vector({ dimensions: 1024 }),
    tsv: tsvector().generatedAlwaysAs((): ReturnType<typeof sql> => sql`to_tsvector('german', ${knowledgeChunks.text})`),
  },
  (t) => [
    index("knowledge_chunks_note_idx").on(t.noteId),
    index("knowledge_chunks_file_idx").on(t.fileId),
    index("knowledge_chunks_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
    index("knowledge_chunks_tsv_idx").using("gin", t.tsv),
  ],
);

export const uploadLinks = pgTable("upload_links", {
  tokenHash: text("token_hash").primaryKey(),
  folder: text(),
  tags: tags(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  fileId: integer("file_id"),
  createdAt: created(),
});

// Finanzen (Beträge in Euro, Ausgaben negativ)

export const financeIncomes = pgTable("finance_incomes", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(), // zugleich Kategorie der passenden Umsätze, z. B. „Gehalt“
  amount: doublePrecision().notNull(), // erwarteter Nettobetrag pro Monat
  note: text(),
  position: integer().notNull().default(0),
  active: boolean().notNull().default(true),
});

export const financeBudgets = pgTable("finance_budgets", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(), // zugleich Kategorie der passenden Umsätze
  kind: text().notNull().default("expense"), // expense | saving
  mode: text().notNull().default("percent"), // percent (vom Monatseinkommen) | fixed (Euro)
  value: doublePrecision().notNull(),
  target: doublePrecision(), // Sparziel (nur saving), z. B. 2000 € Notgroschen
  startBalance: doublePrecision("start_balance").notNull().default(0), // schon vorhandener Stand eines Topfs
  note: text(),
  position: integer().notNull().default(0),
});

export const financeTransactions = pgTable(
  "finance_transactions",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    bookedOn: date("booked_on").notNull(),
    amount: doublePrecision().notNull(),
    counterparty: text(),
    purpose: text(),
    bookingText: text("booking_text"),
    balance: doublePrecision(),
    category: text(),
    categorySource: text("category_source").notNull().default("auto"), // auto | rule | manual
    account: text(), // IBAN des eigenen Kontos
    source: text().notNull().default("csv"), // csv | bank
    hash: text().notNull().unique(), // gegen doppelte Importe
    createdAt: created(),
  },
  (t) => [index("finance_tx_booked_idx").on(t.bookedOn), index("finance_tx_category_idx").on(t.category)],
);

/** Gelernte Zuordnungen: enthält Gegenseite oder Verwendungszweck `pattern`, gilt `category`. */
export const financeRules = pgTable("finance_rules", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  pattern: text().notNull().unique(),
  category: text().notNull(),
  createdAt: created(),
});

// Alerts: Regeln (Overrides der eingebauten Regeln) und Protokoll

export const alertRules = pgTable("alert_rules", {
  key: text().primaryKey(), // z. B. budget_80
  enabled: boolean().notNull().default(true),
  params: jsonb().notNull().default({}),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const alertLog = pgTable(
  "alert_log",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    ruleKey: text("rule_key").notNull(),
    dedupe: text().notNull(), // verhindert doppelte Meldungen, z. B. Monat + Kategorie
    title: text().notNull(),
    body: text().notNull(),
    priority: text().notNull().default("normal"), // low | normal | high
    status: text().notNull().default("pending"), // pending | sent | muted | failed
    createdAt: created(),
    sentAt: ts("sent_at"),
  },
  (t) => [uniqueIndex("alert_log_rule_dedupe_idx").on(t.ruleKey, t.dedupe), index("alert_log_created_idx").on(t.createdAt)],
);

// Telegram: offene Rückfragen (Bestätigen-Buttons) und Agent-Verlauf

export const botPending = pgTable("bot_pending", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  kind: text().notNull(), // tool | meal
  payload: jsonb().notNull(),
  summary: text().notNull(),
  status: text().notNull().default("open"), // open | done | cancelled
  createdAt: created(),
});

export const agentMessages = pgTable(
  "agent_messages",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    role: text().notNull(), // user | assistant
    content: text().notNull(),
    provider: text(),
    createdAt: created(),
  },
  (t) => [index("agent_messages_created_idx").on(t.createdAt)],
);

// Finanzen: Bargeld, Reisen, Aktien

export const cashEntries = pgTable("cash_entries", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  spentOn: date("spent_on").notNull(),
  amount: doublePrecision().notNull(), // positiv = ausgegeben
  note: text(),
  category: text(),
  createdAt: created(),
});

export const trips = pgTable("trips", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date"),
  budget: doublePrecision().notNull().default(0),
  spent: doublePrecision().notNull().default(0), // schon bezahlt (Flug, Unterkunft …)
  note: text(),
  createdAt: created(),
});

export const watchlist = pgTable("watchlist", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  symbol: text().notNull().unique(), // Yahoo-Symbol, z. B. AAPL, SAP.DE, VWCE.DE
  name: text(),
  currency: text(),
  shares: doublePrecision(), // optional: eigener Bestand
  buyPrice: doublePrecision("buy_price"),
  alertPct: doublePrecision("alert_pct").notNull().default(5), // Tagesbewegung, ab der gemeldet wird
  above: doublePrecision(), // Kursziel oben
  below: doublePrecision(), // Kursziel unten
  price: doublePrecision(),
  prevClose: doublePrecision("prev_close"),
  priceAt: ts("price_at"),
  error: text(),
  position: integer().notNull().default(0),
  createdAt: created(),
});

export const stockPrices = pgTable(
  "stock_prices",
  {
    symbol: text().notNull(),
    day: date().notNull(),
    close: doublePrecision().notNull(),
  },
  (t) => [uniqueIndex("stock_prices_symbol_day_idx").on(t.symbol, t.day)],
);

// Training und Gewohnheiten

export const workouts = pgTable(
  "workouts",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    day: date().notNull(),
    type: text().notNull(), // push | pull | legs | other
    note: text(),
    durationMin: integer("duration_min"),
    createdAt: created(),
  },
  (t) => [index("workouts_day_idx").on(t.day)],
);

export const workoutSets = pgTable(
  "workout_sets",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    workoutId: integer("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    exercise: text().notNull(),
    position: integer().notNull().default(0),
    sets: integer().notNull().default(1),
    reps: integer().notNull(),
    weightKg: doublePrecision("weight_kg"),
  },
  (t) => [index("workout_sets_workout_idx").on(t.workoutId), index("workout_sets_exercise_idx").on(t.exercise)],
);

export const habits = pgTable("habits", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
  unit: text(), // z. B. Gläser, h, Schritte; leer = ja/nein
  target: doublePrecision().notNull().default(1),
  step: doublePrecision().notNull().default(1), // Schritt für den +-Button
  remindAt: text("remind_at"), // „HH:MM“ Berliner Zeit; ab dann erinnert der Worker, bis abgehakt ist
  active: boolean().notNull().default(true),
  position: integer().notNull().default(0),
});

export const habitLogs = pgTable(
  "habit_logs",
  {
    habitId: integer("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    day: date().notNull(),
    value: doublePrecision().notNull(),
  },
  (t) => [uniqueIndex("habit_logs_habit_day_idx").on(t.habitId, t.day)],
);

// Sonntags-Planung: Rezepte für die Woche

export const mealPlan = pgTable(
  "meal_plan",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    day: date().notNull(),
    slot: text().notNull(),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    servings: doublePrecision().notNull().default(1),
  },
  (t) => [index("meal_plan_day_idx").on(t.day)],
);
