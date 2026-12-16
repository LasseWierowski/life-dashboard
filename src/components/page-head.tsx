import type { Area } from "./areas";

export function PageHead({ title, sub, children }: { area?: Area; title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {children && <div className="page-head-actions">{children}</div>}
    </header>
  );
}

/** Kartenkopf: Titel und optionaler Link rechts. */
export function CardHead({ title, children }: { area?: Area; Icon?: React.ComponentType<{ "aria-hidden"?: boolean }>; title: string; children?: React.ReactNode }) {
  return (
    <div className="card-head">
      <h2 className="card-head-title">{title}</h2>
      {children && <div className="card-head-extra">{children}</div>}
    </div>
  );
}
