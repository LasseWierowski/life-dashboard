"use client";

import { Ellipsis, LogOut, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logout } from "@/app/login/actions";
import { AREAS } from "./areas";
import { openSearch } from "./command-palette";

// Mobil passen fünf Bereiche in die Leiste, der Rest liegt unter „Mehr“.
const MOBILE_TABS = 5;

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));

export function Nav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const extra = AREAS.slice(MOBILE_TABS);
  const extraActive = extra.some((t) => isActive(pathname, t.href));

  return (
    <nav className="nav">
      <div className="nav-brand">
        <span className="nav-brand-mark">
          <Sparkles aria-hidden />
        </span>
        Life Dashboard
      </div>
      {AREAS.map(({ area, href, label, Icon }, i) => (
        <Link
          key={href}
          href={href}
          className={`nav-link area-${area}${i >= MOBILE_TABS ? " nav-extra" : ""}`}
          aria-current={isActive(pathname, href) ? "page" : undefined}
        >
          <Icon aria-hidden />
          <span>{label}</span>
        </Link>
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
            {extra.map(({ area, href, label, Icon }) => (
              <Link
                key={href}
                href={href}
                className={`nav-sheet-link area-${area}`}
                role="menuitem"
                onClick={() => setMoreOpen(false)}
                aria-current={isActive(pathname, href) ? "page" : undefined}
              >
                <Icon aria-hidden />
                <span>{label}</span>
              </Link>
            ))}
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
        <form action={logout}>
          <button className="nav-link" type="submit" style={{ width: "100%" }}>
            <LogOut aria-hidden style={{ color: "var(--muted)" }} />
            <span>Abmelden</span>
          </button>
        </form>
      </div>
    </nav>
  );
}
