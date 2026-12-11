import { type Area, areaOf } from "./areas";

export function PageHead({ area, title, sub, children }: { area: Area; title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  const { Icon } = areaOf(area);
  return (
    <header className={`page-head area-${area}`}>
      <span className="page-head-icon">
        <Icon aria-hidden />
      </span>
      <div className="page-head-text">
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {children && <div className="page-head-actions">{children}</div>}
    </header>
  );
}

/** Kartenkopf mit Bereichsfarbe, Icon und optionalem Link rechts. */
export function CardHead({ area, Icon, title, children }: { area: Area; Icon?: React.ComponentType<{ "aria-hidden"?: boolean }>; title: string; children?: React.ReactNode }) {
  const I = Icon ?? areaOf(area).Icon;
  return (
    <div className={`card-head area-${area}`}>
      <span className="card-head-icon">
        <I aria-hidden />
      </span>
      <h2 className="card-head-title">{title}</h2>
      {children && <div className="card-head-extra">{children}</div>}
    </div>
  );
}
