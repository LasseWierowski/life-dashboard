// Kleine, eigene SVG-Illustrationen für leere Zustände und den Kopf der Heute-Seite.
import type { Area } from "./areas";

type Kind = "tasks" | "cal" | "food" | "shop" | "notes" | "files" | "goals" | "done" | "money" | "fit" | "alerts";

const AREA: Record<Kind, Area> = { tasks: "tasks", cal: "cal", food: "food", shop: "shop", notes: "know", files: "know", goals: "goals", done: "tasks", money: "money", fit: "fit", alerts: "alerts" };

function Art({ kind }: { kind: Kind }) {
  const soft = { fill: "color-mix(in srgb, var(--area) 14%, transparent)" };
  const line = { fill: "none", stroke: "var(--area)", strokeWidth: 2.2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const muted = { fill: "none", stroke: "var(--border)", strokeWidth: 2.2, strokeLinecap: "round" as const };
  switch (kind) {
    case "tasks":
    case "done":
      return (
        <>
          <rect x="22" y="14" width="56" height="70" rx="10" style={soft} />
          <path d="M34 34l5 5 9-10" {...line} />
          <path d="M55 36h14M34 52h35M34 64h26" {...muted} />
          {kind === "done" && <circle cx="74" cy="76" r="12" style={{ fill: "var(--area)" }} />}
          {kind === "done" && <path d="M69 76l4 4 7-8" stroke="#fff" strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
        </>
      );
    case "cal":
      return (
        <>
          <rect x="16" y="22" width="68" height="60" rx="10" style={soft} />
          <path d="M16 38h68M32 14v14M68 14v14" {...line} />
          <circle cx="36" cy="54" r="3.5" style={{ fill: "var(--area)" }} />
          <path d="M48 54h20M30 68h38" {...muted} />
        </>
      );
    case "food":
      return (
        <>
          <ellipse cx="50" cy="60" rx="36" ry="10" style={soft} />
          <path d="M16 54h68a34 22 0 0 1-68 0z" style={soft} />
          <path d="M16 54h68M30 54c0-12 9-22 20-22s20 10 20 22" {...line} />
          <path d="M42 22c2 4-2 6 0 10M54 20c2 4-2 6 0 10" {...muted} />
        </>
      );
    case "shop":
      return (
        <>
          <path d="M20 36h60l-6 44H26z" style={soft} />
          <path d="M20 36h60l-6 44H26zM36 36c0-10 6-18 14-18s14 8 14 18" {...line} />
          <path d="M38 52v14M50 52v14M62 52v14" {...muted} />
        </>
      );
    case "notes":
      return (
        <>
          <path d="M18 20h28a8 8 0 0 1 8 8v54a8 8 0 0 0-8-8H18z" style={soft} />
          <path d="M82 20H58a8 8 0 0 0-8 8v54a8 8 0 0 1 8-8h24z" style={soft} />
          <path d="M18 20h28a8 8 0 0 1 8 8v54M82 20H58a8 8 0 0 0-4 1" {...line} />
          <path d="M26 36h16M26 46h16M62 36h12M62 46h12" {...muted} />
        </>
      );
    case "files":
      return (
        <>
          <path d="M14 30a6 6 0 0 1 6-6h20l8 8h32a6 6 0 0 1 6 6v38a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" style={soft} />
          <path d="M14 30a6 6 0 0 1 6-6h20l8 8h32a6 6 0 0 1 6 6v38a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" {...line} />
          <path d="M50 46v20M41 56l9-10 9 10" {...line} />
        </>
      );
    case "money":
      return (
        <>
          <circle cx="50" cy="52" r="30" style={soft} />
          <circle cx="50" cy="52" r="20" {...line} />
          <path d="M56 44a8 8 0 1 0 0 16M40 49h12M40 55h12" {...line} />
        </>
      );
    case "fit":
      return (
        <>
          <rect x="14" y="30" width="72" height="44" rx="12" style={soft} />
          <path d="M30 52h40M24 40v24M30 36v32M70 36v32M76 40v24" {...line} />
        </>
      );
    case "alerts":
      return (
        <>
          <circle cx="50" cy="50" r="32" style={soft} />
          <path d="M36 62V48a14 14 0 0 1 28 0v14l4 5H32zM45 72a5 5 0 0 0 10 0" {...line} />
        </>
      );
    case "goals":
      return (
        <>
          <circle cx="50" cy="52" r="32" style={soft} />
          <circle cx="50" cy="52" r="20" {...muted} />
          <circle cx="50" cy="52" r="7" style={{ fill: "var(--area)" }} />
          <path d="M50 52l24-26M68 22l6 4 4-8" {...line} />
        </>
      );
  }
}

export function EmptyState({ kind, title, children }: { kind: Kind; title: string; children?: React.ReactNode }) {
  return (
    <div className={`empty area-${AREA[kind]}`}>
      <svg viewBox="0 0 100 100" className="empty-art" aria-hidden>
        <Art kind={kind} />
      </svg>
      <p className="empty-title">{title}</p>
      {children && <div className="empty-sub">{children}</div>}
    </div>
  );
}

export type DayPhase = "morning" | "day" | "evening" | "night";

export function dayPhase(hour: number): DayPhase {
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "day";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

/** Dezente Landschaft je nach Tageszeit (Sonne wandert, nachts Mond und Sterne). */
export function SkyScene({ phase }: { phase: DayPhase }) {
  const sun = { morning: { x: 250, y: 70 }, day: { x: 330, y: 34 }, evening: { x: 420, y: 74 }, night: { x: 400, y: 36 } }[phase];
  return (
    <svg viewBox="0 0 480 120" preserveAspectRatio="xMaxYMax slice" className="sky-scene" aria-hidden>
      {phase === "night" && [[60, 20], [130, 44], [210, 16], [300, 50], [350, 18], [450, 30], [250, 60]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 2 ? 1.2 : 1.8} className="sky-star" />)}
      <circle cx={sun.x} cy={sun.y} r={phase === "night" ? 14 : 18} className={phase === "night" ? "sky-moon" : "sky-sun"} />
      {phase === "night" && <circle cx={sun.x + 7} cy={sun.y - 5} r={12} className="sky-moon-cut" />}
      <path d="M0 96 C80 70 140 74 210 88 S350 70 480 84 V120 H0Z" className="sky-hill-back" />
      <path d="M0 108 C90 92 170 100 250 106 S400 94 480 102 V120 H0Z" className="sky-hill-front" />
    </svg>
  );
}
