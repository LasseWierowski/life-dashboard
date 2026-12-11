"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logout } from "@/app/login/actions";

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

const tabs = [
  { href: "/", label: "Heute", d: "M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" },
  { href: "/aufgaben", label: "Aufgaben", d: "M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" },
  { href: "/kalender", label: "Kalender", d: "M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" },
  { href: "/essen", label: "Essen", d: "M7 2v20M4 2v6a3 3 0 0 0 6 0V2M17 2c-2 2-3 5-3 8h3v12" },
  { href: "/einkauf", label: "Einkauf", d: "M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0" },
  { href: "/wissen", label: "Wissen", d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" },
  { href: "/goals", label: "Goals", d: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" },
];

// Mobil passen fünf Tabs in die Leiste, der Rest liegt unter „Mehr“.
const MOBILE_TABS = 5;
const moreIcon = "M5 12h.01M12 12h.01M19 12h.01";

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));

export function Nav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const extra = tabs.slice(MOBILE_TABS);
  const extraActive = extra.some((t) => isActive(pathname, t.href));

  return (
    <nav className="nav">
      <div className="nav-brand">Life Dashboard</div>
      {tabs.map((t, i) => (
        <Link
          key={t.href}
          href={t.href}
          className={i >= MOBILE_TABS ? "nav-link nav-extra" : "nav-link"}
          aria-current={isActive(pathname, t.href) ? "page" : undefined}
        >
          {icon(t.d)}
          <span>{t.label}</span>
        </Link>
      ))}
      <button
        type="button"
        className="nav-link nav-more"
        aria-expanded={moreOpen}
        aria-current={extraActive ? "page" : undefined}
        onClick={() => setMoreOpen((o) => !o)}
      >
        {icon(moreIcon)}
        <span>Mehr</span>
      </button>
      {moreOpen && (
        <>
          <div className="nav-backdrop" onClick={() => setMoreOpen(false)} />
          <div className="nav-sheet" role="menu">
            {extra.map((t) => (
              <Link key={t.href} href={t.href} className="nav-sheet-link" role="menuitem" onClick={() => setMoreOpen(false)} aria-current={isActive(pathname, t.href) ? "page" : undefined}>
                {icon(t.d)}
                <span>{t.label}</span>
              </Link>
            ))}
            <form action={logout}>
              <button className="nav-sheet-link" type="submit" role="menuitem">
                {icon("M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9")}
                <span>Abmelden</span>
              </button>
            </form>
          </div>
        </>
      )}
      <form action={logout} className="nav-logout">
        <button className="button-ghost" type="submit">Abmelden</button>
      </form>
    </nav>
  );
}
