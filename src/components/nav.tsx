"use client";

import { Ellipsis, LogOut, Search, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useState } from "react";
import { logout } from "@/app/login/actions";
import { AREAS } from "./areas";
import { openSearch } from "./command-palette";

/**
 * Mobil liegt „Heute“ in der Mitte und steht erhöht; links und rechts je ein
 * Bereich, ganz rechts „Mehr“. Alles Übrige liegt unter „Mehr“.
 */
const MOBILE_SLOTS: Record<string, number> = { "/aufgaben": 1, "/kalender": 2, "/": 3, "/essen": 4 };

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));

function Mark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M14.5 5.5 L22 18 L7 18 Z" fill="currentColor" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" opacity="0.45" />
      <path d="M8.5 11 L14 18 L3 18 Z" fill="var(--accent)" stroke="var(--accent)" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

export function Nav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const extra = AREAS.filter((a) => MOBILE_SLOTS[a.href] == null);
  const extraActive = extra.some((t) => isActive(pathname, t.href));

  return (
    <nav className="nav">
      <div className="nav-brand">
        <Mark />
        Life Dashboard
      </div>
      {AREAS.map(({ href, label, group, Icon }, i) => (
        <Fragment key={href}>
          {AREAS[i - 1]?.group !== group && <span className="nav-group-label">{group}</span>}
          <Link
            href={href}
            className={`nav-link${MOBILE_SLOTS[href] == null ? " nav-extra" : ""}${href === "/" ? " nav-home" : ""}`}
            style={{ ["--order" as string]: MOBILE_SLOTS[href] }}
            aria-current={isActive(pathname, href) ? "page" : undefined}
          >
            <Icon aria-hidden />
            <span>{label}</span>
          </Link>
        </Fragment>
      ))}
      <button type="button" className="nav-link nav-more" aria-expanded={moreOpen} aria-current={extraActive ? "page" : undefined} onClick={() => setMoreOpen((o) => !o)}>
        <Ellipsis aria-hidden />
        <span>Mehr</span>
      </button>
      {moreOpen && (
        <>
          <div className="nav-backdrop" onClick={() => setMoreOpen(false)} />
          <div className="nav-sheet" role="menu">
            <button
              type="button"
              className="nav-sheet-link"
              role="menuitem"
              onClick={() => {
                setMoreOpen(false);
                openSearch();
              }}
            >
              <Search aria-hidden />
              <span>Suche</span>
            </button>
            {extra.map(({ href, label, Icon }) => (
              <Link key={href} href={href} className="nav-sheet-link" role="menuitem" onClick={() => setMoreOpen(false)} aria-current={isActive(pathname, href) ? "page" : undefined}>
                <Icon aria-hidden />
                <span>{label}</span>
              </Link>
            ))}
            <Link href="/einstellungen" className="nav-sheet-link" role="menuitem" onClick={() => setMoreOpen(false)} aria-current={isActive(pathname, "/einstellungen") ? "page" : undefined}>
              <Settings aria-hidden />
              <span>Einstellungen</span>
            </Link>
            <form action={logout}>
              <button className="nav-sheet-link" type="submit" role="menuitem">
                <LogOut aria-hidden />
                <span>Abmelden</span>
              </button>
            </form>
          </div>
        </>
      )}
      <div className="nav-bottom">
        <Link href="/einstellungen" className="nav-link" aria-current={isActive(pathname, "/einstellungen") ? "page" : undefined}>
          <Settings aria-hidden />
          <span>Einstellungen</span>
        </Link>
        <form action={logout}>
          <button className="nav-link" type="submit" style={{ width: "100%" }}>
            <LogOut aria-hidden />
            <span>Abmelden</span>
          </button>
        </form>
      </div>
    </nav>
  );
}
