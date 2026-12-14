import { BookOpen, CalendarDays, ListTodo, type LucideIcon, ShoppingBasket, Sun, Target, UtensilsCrossed, Wallet } from "lucide-react";

export type Area = "today" | "tasks" | "cal" | "food" | "shop" | "know" | "goals" | "money";

export const AREAS: { area: Area; href: string; label: string; Icon: LucideIcon }[] = [
  { area: "today", href: "/", label: "Heute", Icon: Sun },
  { area: "tasks", href: "/aufgaben", label: "Aufgaben", Icon: ListTodo },
  { area: "cal", href: "/kalender", label: "Kalender", Icon: CalendarDays },
  { area: "food", href: "/essen", label: "Essen", Icon: UtensilsCrossed },
  { area: "shop", href: "/einkauf", label: "Einkauf", Icon: ShoppingBasket },
  { area: "money", href: "/finanzen", label: "Finanzen", Icon: Wallet },
  { area: "know", href: "/wissen", label: "Wissen", Icon: BookOpen },
  { area: "goals", href: "/goals", label: "Goals", Icon: Target },
];

export const areaOf = (a: Area) => AREAS.find((x) => x.area === a)!;
