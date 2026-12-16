import { Bell, BookOpen, CalendarDays, CircleCheck, Dumbbell, ListTodo, type LucideIcon, ShoppingBasket, Sun, Target, UtensilsCrossed, Wallet } from "lucide-react";

export type Area = "today" | "tasks" | "cal" | "food" | "shop" | "know" | "goals" | "money" | "fit" | "habits" | "alerts";

export const AREAS: { area: Area; href: string; label: string; group: string; Icon: LucideIcon }[] = [
  { area: "today", href: "/", label: "Heute", group: "Tag", Icon: Sun },
  { area: "tasks", href: "/aufgaben", label: "Aufgaben", group: "Tag", Icon: ListTodo },
  { area: "cal", href: "/kalender", label: "Kalender", group: "Tag", Icon: CalendarDays },
  { area: "food", href: "/essen", label: "Essen", group: "Alltag", Icon: UtensilsCrossed },
  { area: "shop", href: "/einkauf", label: "Einkauf", group: "Alltag", Icon: ShoppingBasket },
  { area: "fit", href: "/training", label: "Training", group: "Alltag", Icon: Dumbbell },
  { area: "habits", href: "/gewohnheiten", label: "Gewohnheiten", group: "Alltag", Icon: CircleCheck },
  { area: "money", href: "/finanzen", label: "Finanzen", group: "Überblick", Icon: Wallet },
  { area: "goals", href: "/goals", label: "Ziele", group: "Überblick", Icon: Target },
  { area: "know", href: "/wissen", label: "Wissen", group: "Überblick", Icon: BookOpen },
  { area: "alerts", href: "/alerts", label: "Alerts", group: "Überblick", Icon: Bell },
];

export const areaOf = (a: Area) => AREAS.find((x) => x.area === a)!;
