// Kleine, eigene Strichzeichnungen für leere Zustände. Eine Linie, Farbe von .empty-art.
type Kind = "tasks" | "cal" | "food" | "shop" | "notes" | "files" | "goals" | "done" | "money" | "fit" | "alerts";

function Art({ kind }: { kind: Kind }) {
  const line = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (kind) {
    case "tasks":
    case "done":
      return (
        <>
          <rect x="22" y="16" width="56" height="68" rx="10" {...line} />
          <path d="M34 36l5 5 9-10M34 56h32M34 68h22" {...line} />
        </>
      );
    case "cal":
      return (
        <>
          <rect x="16" y="24" width="68" height="58" rx="10" {...line} />
          <path d="M16 40h68M32 16v14M68 16v14M34 56h12M54 56h12" {...line} />
        </>
      );
    case "food":
      return (
        <>
          <path d="M16 54h68a34 22 0 0 1-68 0z" {...line} />
          <path d="M30 54c0-12 9-22 20-22s20 10 20 22M12 78h76" {...line} />
        </>
      );
    case "shop":
      return (
        <>
          <path d="M20 36h60l-6 44H26z" {...line} />
          <path d="M36 36c0-10 6-18 14-18s14 8 14 18M38 52v14M50 52v14M62 52v14" {...line} />
        </>
      );
    case "notes":
      return (
        <>
          <path d="M18 20h28a8 8 0 0 1 8 8v54a8 8 0 0 0-8-8H18zM82 20H58a8 8 0 0 0-8 8v54" {...line} />
          <path d="M26 38h16M26 50h16M62 38h12M62 50h12" {...line} />
        </>
      );
    case "files":
      return (
        <>
          <path d="M14 30a6 6 0 0 1 6-6h20l8 8h32a6 6 0 0 1 6 6v38a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" {...line} />
          <path d="M50 46v20M41 56l9-10 9 10" {...line} />
        </>
      );
    case "money":
      return (
        <>
          <circle cx="50" cy="52" r="26" {...line} />
          <path d="M56 44a8 8 0 1 0 0 16M40 49h12M40 55h12" {...line} />
        </>
      );
    case "fit":
      return (
        <>
          <path d="M30 52h40M24 40v24M30 36v32M70 36v32M76 40v24" {...line} />
        </>
      );
    case "alerts":
      return <path d="M36 62V48a14 14 0 0 1 28 0v14l4 5H32zM45 72a5 5 0 0 0 10 0" {...line} />;
    case "goals":
      return (
        <>
          <circle cx="50" cy="52" r="28" {...line} />
          <circle cx="50" cy="52" r="14" {...line} />
          <path d="M50 52l22-24" {...line} />
        </>
      );
  }
}

export function EmptyState({ kind, title, children }: { kind: Kind; title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <svg viewBox="0 0 100 100" className="empty-art" aria-hidden>
        <Art kind={kind} />
      </svg>
      <p className="empty-title">{title}</p>
      {children && <div className="empty-sub">{children}</div>}
    </div>
  );
}
