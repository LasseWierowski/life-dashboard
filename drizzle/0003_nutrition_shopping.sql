CREATE TABLE "foods" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "foods_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"brand" text,
	"kcal" double precision NOT NULL,
	"protein" double precision NOT NULL,
	"fat" double precision NOT NULL,
	"carbs" double precision NOT NULL,
	"portion_g" double precision,
	"source" text DEFAULT 'manual' NOT NULL,
	"barcode" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "foods_barcode_unique" UNIQUE("barcode")
);
--> statement-breakpoint
CREATE TABLE "meal_logs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "meal_logs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"eaten_at" timestamp with time zone DEFAULT now() NOT NULL,
	"slot" text NOT NULL,
	"food_id" integer,
	"recipe_id" integer,
	"grams" double precision,
	"servings" double precision,
	"label" text NOT NULL,
	"kcal" double precision NOT NULL,
	"protein" double precision DEFAULT 0 NOT NULL,
	"fat" double precision DEFAULT 0 NOT NULL,
	"carbs" double precision DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nutrition_targets" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "nutrition_targets_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"valid_from" date NOT NULL,
	"kcal" double precision NOT NULL,
	"protein" double precision NOT NULL,
	"fat" double precision NOT NULL,
	"carbs" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nutrition_targets_valid_from_unique" UNIQUE("valid_from")
);
--> statement-breakpoint
CREATE TABLE "recipe_items" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "recipe_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"recipe_id" integer NOT NULL,
	"food_id" integer NOT NULL,
	"grams" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recipes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "recipes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"servings" double precision DEFAULT 1 NOT NULL,
	"total_weight_g" double precision,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shopping_items" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shopping_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"list_id" integer NOT NULL,
	"name" text NOT NULL,
	"quantity" double precision,
	"unit" text,
	"checked" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"food_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shopping_lists" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shopping_lists_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weights" (
	"date" date PRIMARY KEY NOT NULL,
	"kg" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meal_logs" ADD CONSTRAINT "meal_logs_food_id_foods_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."foods"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_logs" ADD CONSTRAINT "meal_logs_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_items" ADD CONSTRAINT "recipe_items_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_items" ADD CONSTRAINT "recipe_items_food_id_foods_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."foods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_items_list_id_shopping_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."shopping_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_items_food_id_foods_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."foods"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "foods_name_idx" ON "foods" USING btree ("name");--> statement-breakpoint
CREATE INDEX "meal_logs_eaten_idx" ON "meal_logs" USING btree ("eaten_at");--> statement-breakpoint
CREATE INDEX "recipe_items_recipe_idx" ON "recipe_items" USING btree ("recipe_id");--> statement-breakpoint
CREATE INDEX "shopping_items_list_idx" ON "shopping_items" USING btree ("list_id","checked","position");--> statement-breakpoint
-- Startdaten: Grundnahrungsmittel (je 100 g), Rezepte, Ziel Lean Bulk
INSERT INTO "foods" ("name", "kcal", "protein", "fat", "carbs", "portion_g") VALUES
  ('Haferflocken', 372, 13.5, 7, 58.7, 80),
  ('Milch 1,5 %', 47, 3.4, 1.5, 4.9, 250),
  ('Banane', 93, 1.1, 0.2, 20, 120),
  ('Erdnussbutter', 610, 25, 50, 12, 20),
  ('Skyr natur', 63, 11, 0.2, 4, 250),
  ('Hähnchenbrust (roh)', 105, 23.5, 1.2, 0, 200),
  ('Reis (roh)', 350, 7.5, 0.6, 77, 75),
  ('Olivenöl', 884, 0, 100, 0, 10),
  ('Brokkoli', 34, 2.8, 0.4, 4, 200),
  ('Vollkornbrot', 220, 7.5, 1.5, 40, 50),
  ('Ei (Größe M)', 140, 12.5, 9.7, 0.7, 60),
  ('Rote Linsen (roh)', 330, 24, 1.5, 49, 80),
  ('Kokosmilch', 197, 1.9, 20, 3.3, 100),
  ('Whey Protein', 380, 78, 6, 6, 30),
  ('Nussmix', 620, 20, 54, 9, 30);
--> statement-breakpoint
INSERT INTO "recipes" ("name", "servings", "notes") VALUES
  ('Bulk-Shake', 1, 'Alles in den Mixer, 30 Sekunden mixen.'),
  ('Linsen-Curry mit Reis', 3, 'Linsen mit Kokosmilch und Brokkoli 15 Minuten köcheln, Reis separat kochen. Mit Currypaste oder Gewürzen abschmecken.'),
  ('Overnight Oats', 1, 'Abends alles verrühren, über Nacht in den Kühlschrank.');
--> statement-breakpoint
INSERT INTO "recipe_items" ("recipe_id", "food_id", "grams")
SELECT r.id, f.id, v.grams
FROM (VALUES
  ('Bulk-Shake', 'Milch 1,5 %', 400), ('Bulk-Shake', 'Haferflocken', 80), ('Bulk-Shake', 'Banane', 120),
  ('Bulk-Shake', 'Erdnussbutter', 30), ('Bulk-Shake', 'Whey Protein', 30),
  ('Linsen-Curry mit Reis', 'Rote Linsen (roh)', 240), ('Linsen-Curry mit Reis', 'Reis (roh)', 225),
  ('Linsen-Curry mit Reis', 'Kokosmilch', 400), ('Linsen-Curry mit Reis', 'Brokkoli', 300), ('Linsen-Curry mit Reis', 'Olivenöl', 15),
  ('Overnight Oats', 'Haferflocken', 80), ('Overnight Oats', 'Milch 1,5 %', 200), ('Overnight Oats', 'Skyr natur', 150),
  ('Overnight Oats', 'Banane', 100), ('Overnight Oats', 'Erdnussbutter', 15)
) AS v(recipe, food, grams)
JOIN "recipes" r ON r.name = v.recipe
JOIN "foods" f ON f.name = v.food;
--> statement-breakpoint
-- Beispielziel, damit die Seite nicht leer startet. Eigene Werte unter Einstellungen
-- oder über den Rechner unter /einstellungen/rechner setzen.
INSERT INTO "nutrition_targets" ("valid_from", "kcal", "protein", "fat", "carbs") VALUES ('2000-01-01', 2000, 120, 65, 230);
