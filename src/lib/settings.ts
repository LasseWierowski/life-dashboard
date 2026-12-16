// Allgemeine App-Einstellungen. Ein Nutzer, ein Datensatz, als JSON in settings.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { type Actor, audit } from "./services";

const KEY = "app";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_LABEL: Record<Theme, string> = { system: "Wie das System", light: "Hell", dark: "Dunkel" };

export const START_PAGES = ["/", "/aufgaben", "/essen", "/gewohnheiten", "/finanzen"] as const;

export type AppSettings = {
  /** Anrede in Telegram-Nachrichten. */
  name: string;
  theme: Theme;
  /** Mit Namen ansprechen, wenn einer gesetzt ist. */
  greetByName: boolean;
  /** Nach dem Anmelden hierhin. */
  startPage: string;
  /** Wochenrückblick sonntags und Monatsrückblick am Monatsersten per Telegram. */
  weeklyReview: boolean;
  monthlyReview: boolean;
};

const DEFAULTS: AppSettings = { name: "", theme: "system", greetByName: true, startPage: "/", weeklyReview: true, monthlyReview: true };

export async function getSettings(): Promise<AppSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY));
  if (!row) return DEFAULTS;
  try {
    return { ...DEFAULTS, ...(JSON.parse(row.value) as Partial<AppSettings>) };
  } catch {
    return DEFAULTS;
  }
}

export async function saveSettings(actor: Actor, patch: Partial<AppSettings>) {
  const next = { ...(await getSettings()), ...patch };
  const value = JSON.stringify(next);
  await db.insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  await audit(actor, "update", "settings", null, patch);
  return next;
}

/** Der Name für eine Anrede, oder null wenn keiner gesetzt oder die Anrede aus ist. */
export async function salutationName() {
  const s = await getSettings();
  return s.greetByName && s.name.trim() ? s.name.trim() : null;
}
