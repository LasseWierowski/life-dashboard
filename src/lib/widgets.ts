// Welche Kacheln es auf der Heute-Seite gibt. Die Reihenfolge in den Einstellungen bestimmt die Anzeige.
import type { Area } from "@/components/areas";

export type WidgetDef = {
  key: string;
  label: string;
  hint: string;
  area: Area;
  href: string;
  /** Nimmt auf dem Desktop die volle Breite statt einer Spalte. */
  wide?: boolean;
};

export const WIDGETS: WidgetDef[] = [
  { key: "food", label: "Essen", hint: "Was heute noch fehlt, mit Ringen für Kalorien und Makros", area: "food", href: "/essen", wide: true },
  { key: "habits", label: "Gewohnheiten", hint: "Die heutigen Gewohnheiten zum Abhaken", area: "habits", href: "/gewohnheiten" },
  { key: "events", label: "Termine", hint: "Was heute ansteht", area: "cal", href: "/kalender" },
  { key: "tasks", label: "Fällig", hint: "Überfällige Aufgaben und was heute dran ist", area: "tasks", href: "/aufgaben" },
  { key: "weight", label: "Gewicht", hint: "Verlauf gegen den Plan", area: "food", href: "/essen#gewicht", wide: true },
  { key: "training", label: "Training", hint: "Was als Nächstes dran ist", area: "fit", href: "/training" },
  { key: "money", label: "Geld", hint: "Was diesen Monat noch frei ist", area: "money", href: "/finanzen" },
  { key: "shopping", label: "Einkauf", hint: "Offene Posten der letzten Liste", area: "shop", href: "/einkauf" },
  { key: "goals", label: "Ziele", hint: "Woran du gerade arbeitest", area: "goals", href: "/goals" },
];

export const WIDGET_KEYS = WIDGETS.map((w) => w.key);
export const widgetDef = (key: string) => WIDGETS.find((w) => w.key === key);

export const DEFAULT_WIDGETS = ["food", "habits", "events", "tasks", "weight", "training", "money", "shopping"];

/** Unbekanntes und Doppeltes raus, damit eine alte Einstellung nie die Seite bricht. */
export function cleanWidgets(list: unknown): string[] {
  if (!Array.isArray(list)) return DEFAULT_WIDGETS;
  const seen = new Set<string>();
  const out = list.filter((k): k is string => typeof k === "string" && WIDGET_KEYS.includes(k) && !seen.has(k) && !!seen.add(k));
  return out;
}
