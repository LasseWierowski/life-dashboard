import { type AnyPgColumn, boolean, date, index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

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
