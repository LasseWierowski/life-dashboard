import { Bell, BookOpen, CalendarDays, Dumbbell, ListTodo, type LucideIcon, ShoppingBasket, Sun, Target, UtensilsCrossed, Wallet } from "lucide-react";

export type Area = "today" | "tasks" | "cal" | "food" | "shop" | "know" | "goals" | "money" | "fit" | "alerts";

export const AREAS: { area: Area; href: string; label: string; Icon: LucideIcon }[] = [
  { area: "today", href: "/", label: "Heute", Icon: Sun },
  { area: "tasks", href: "/aufgaben", label: "Aufgaben", Icon: ListTodo },
  { area: "cal", href: "/kalender", label: "Kalender", Icon: CalendarDays },
  { area: "food", href: "/essen", label: "Essen", Icon: UtensilsCrossed },
  { area: "shop", href: "/einkauf", label: "Einkauf", Icon: ShoppingBasket },
  { area: "money", href: "/finanzen", label: "Finanzen", Icon: Wallet },
  { area: "fit", href: "/training", label: "Fitness", Icon: Dumbbell },
  { area: "know", href: "/wissen", label: "Wissen", Icon: BookOpen },
  { area: "goals", href: "/goals", label: "Goals", Icon: Target },
  { area: "alerts", href: "/alerts", label: "Alerts", Icon: Bell },
];

export const areaOf = (a: Area) => AREAS.find((x) => x.area === a)!;
