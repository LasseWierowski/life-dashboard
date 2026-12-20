// Allgemeine App-Einstellungen. Ein Nutzer, ein Datensatz, als JSON in settings.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { type Actor, audit } from "./services";
import { cleanWidgets, DEFAULT_WIDGETS } from "./widgets";

const KEY = "app";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_LABEL: Record<Theme, string> = { system: "Wie das System", light: "Hell", dark: "Dunkel" };

export const START_PAGES = ["/", "/aufgaben", "/essen", "/gewohnheiten", "/finanzen"] as const;

export const SEXES = ["m", "w"] as const;
export type Sex = (typeof SEXES)[number];
export const SEX_LABEL: Record<Sex, string> = { m: "Männlich", w: "Weiblich" };

/** PAL-Faktoren: Grundumsatz mal Faktor ergibt den Tagesbedarf. */
export const ACTIVITIES = [
  { key: "low", pal: 1.3, label: "Sitzend", hint: "Büro, kaum Bewegung" },
  { key: "light", pal: 1.45, label: "Leicht aktiv", hint: "etwas Alltagsbewegung, 1–2 Trainings" },
  { key: "mid", pal: 1.6, label: "Mittel", hint: "3–4 Trainings die Woche" },
  { key: "high", pal: 1.75, label: "Hoch", hint: "5–6 Trainings oder körperliche Arbeit" },
  { key: "very", pal: 1.9, label: "Sehr hoch", hint: "tägliches hartes Training" },
] as const;
export type Activity = (typeof ACTIVITIES)[number]["key"];
export const palOf = (a: Activity) => ACTIVITIES.find((x) => x.key === a)?.pal ?? 1.6;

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
  /** Körperdaten für den Rechner. */
  sex: Sex;
  birthYear: number | null;
  heightCm: number | null;
  activity: Activity;
  /** Protein je kg Körpergewicht, die Grundlage der Makroverteilung. */
  proteinPerKg: number;
  /** Anteil der Kalorien aus Fett. */
  fatShare: number;
  /** Mahlzeiten am Tag, die der Essensplan verteilt. */
  mealsPerDay: number;
  /** Die Kacheln der Heute-Seite, in dieser Reihenfolge. Was fehlt, ist ausgeblendet. */
  widgets: string[];
};

const DEFAULTS: AppSettings = {
  name: "",
  theme: "system",
  greetByName: true,
  startPage: "/",
  weeklyReview: true,
  monthlyReview: true,
  sex: "m",
  birthYear: null,
  heightCm: null,
  activity: "mid",
  proteinPerKg: 2,
  fatShare: 0.25,
  mealsPerDay: 4,
  widgets: DEFAULT_WIDGETS,
};

export async function getSettings(): Promise<AppSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY));
  if (!row) return DEFAULTS;
  try {
    const saved = JSON.parse(row.value) as Partial<AppSettings>;
    return { ...DEFAULTS, ...saved, widgets: saved.widgets ? cleanWidgets(saved.widgets) : DEFAULTS.widgets };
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
