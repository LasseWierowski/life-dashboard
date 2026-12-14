CREATE TABLE "finance_budgets" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "finance_budgets_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"kind" text DEFAULT 'expense' NOT NULL,
	"mode" text DEFAULT 'percent' NOT NULL,
	"value" double precision NOT NULL,
	"target" double precision,
	"start_balance" double precision DEFAULT 0 NOT NULL,
	"note" text,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "finance_budgets_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "finance_incomes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "finance_incomes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"amount" double precision NOT NULL,
	"note" text,
	"position" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "finance_incomes_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "finance_rules" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "finance_rules_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"pattern" text NOT NULL,
	"category" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_rules_pattern_unique" UNIQUE("pattern")
);
--> statement-breakpoint
CREATE TABLE "finance_transactions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "finance_transactions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"booked_on" date NOT NULL,
	"amount" double precision NOT NULL,
	"counterparty" text,
	"purpose" text,
	"booking_text" text,
	"balance" double precision,
	"category" text,
	"category_source" text DEFAULT 'auto' NOT NULL,
	"account" text,
	"source" text DEFAULT 'csv' NOT NULL,
	"hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_transactions_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
CREATE INDEX "finance_tx_booked_idx" ON "finance_transactions" USING btree ("booked_on");--> statement-breakpoint
CREATE INDEX "finance_tx_category_idx" ON "finance_transactions" USING btree ("category");--> statement-breakpoint
INSERT INTO "finance_incomes" ("name", "amount", "note", "position") VALUES
  ('Gehalt', 0, 'Beispiel', 1),
  
  --> statement-breakpoint
INSERT INTO "finance_budgets" ("name", "kind", "mode", "value", "target", "note", "position") VALUES
  ('Miete', 'expense', 'fixed', 0, NULL, 'Beispiel', 1),
  ('Fixkosten & Abos', 'expense', 'fixed', 0, NULL, 'Beispiel', 2),
  ('Lebensmittel', 'expense', 'percent', 14, NULL, 'Wocheneinkauf mit Liste', 3),
  ('Tanken & Mobilität', 'expense', 'percent', 11, NULL, NULL, 4),
  ('Essen außer Haus', 'expense', 'percent', 7, NULL, 'inkl. Bäcker, Mensa, Lieferdienste, Ausgehen', 5),
  ('Kleidung & Shopping', 'expense', 'percent', 7, NULL, 'inkl. Drogerie und Haushalt', 6),
  ('Bargeld', 'expense', 'percent', 5, NULL, 'fester Betrag am Monatsanfang', 7),
  ('Freizeit & Sonstiges', 'expense', 'percent', 3.5, NULL, NULL, 8),
  ('Notgroschen', 'saving', 'percent', 7, NULL, NULL, 9),
  ('Investment', 'saving', 'percent', 7, NULL, 'je zur Hälfte Altersvorsorgedepot und ETF-Sparplan', 10),
  ('Urlaub', 'saving', 'percent', 12, NULL, 'Urlaubs-Unterkonto', 11);
