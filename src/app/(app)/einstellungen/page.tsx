import { CalendarRange } from "lucide-react";
import Link from "next/link";
import { saveSettingsAction } from "@/app/(app)/einstellungen/actions";
import { PageHead } from "@/components/page-head";
import { AREAS } from "@/components/areas";
import { requireUser } from "@/lib/auth";
import { getSettings, START_PAGES, THEME_LABEL, THEMES } from "@/lib/settings";
import { getChatId } from "@/lib/telegram";

const pageLabel = (href: string) => AREAS.find((a) => a.href === href)?.label ?? href;

export default async function SettingsPage() {
  const [user, s, chatId] = await Promise.all([requireUser(), getSettings(), getChatId()]);

  return (
    <>
      <PageHead area="today" title="Einstellungen" sub={`Angemeldet als ${user.username}`} />

      <div className="grid cols-main-side">
        <form action={saveSettingsAction} className="stack-lg">
          <section>
            <div className="block-head">
              <h2 className="block-title">Profil</h2>
            </div>
            <div className="field">
              <label htmlFor="name">Vorname</label>
              <input className="input" id="name" name="name" defaultValue={s.name} placeholder="Lasse" maxLength={40} autoComplete="given-name" />
              <small className="muted">Damit spricht dich der Telegram-Bot an.</small>
            </div>
            <label className="toggle-row">
              <span>
                <b>Mit Namen ansprechen</b>
                <span className="small muted" style={{ display: "block" }}>
                  „Hey {s.name || "Lasse"}, Kreatin war um 09:00 dran“ statt nur der Meldung.
                </span>
              </span>
              <input type="checkbox" name="greetByName" defaultChecked={s.greetByName} />
            </label>
          </section>

          <section>
            <div className="block-head">
              <h2 className="block-title">Darstellung</h2>
            </div>
            <div className="field">
              <label htmlFor="theme">Thema</label>
              <select className="input" id="theme" name="theme" defaultValue={s.theme}>
                {THEMES.map((t) => (
                  <option key={t} value={t}>
                    {THEME_LABEL[t]}
                  </option>
                ))}
              </select>
              <small className="muted">„Wie das System“ folgt der Einstellung von Handy oder Rechner.</small>
            </div>
            <div className="field">
              <label htmlFor="startPage">Startseite nach dem Anmelden</label>
              <select className="input" id="startPage" name="startPage" defaultValue={s.startPage}>
                {START_PAGES.map((p) => (
                  <option key={p} value={p}>
                    {pageLabel(p)}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section>
            <div className="block-head">
              <h2 className="block-title">Telegram</h2>
            </div>
            <p className="small muted">{chatId ? "Ein Chat ist verbunden, der Bot schreibt dir." : "Noch kein Chat verbunden. Schreib dem Bot einmal /start."}</p>
            <label className="toggle-row">
              <span>
                <b>Wochenrückblick sonntags</b>
                <span className="small muted" style={{ display: "block" }}>
                  18 Uhr, mit Knöpfen für Wochenplan und Einkaufsliste.
                </span>
              </span>
              <input type="checkbox" name="weeklyReview" defaultChecked={s.weeklyReview} />
            </label>
            <label className="toggle-row">
              <span>
                <b>Monatsrückblick am Monatsersten</b>
                <span className="small muted" style={{ display: "block" }}>
                  9 Uhr, der Rückblick auf den vergangenen Monat.
                </span>
              </span>
              <input type="checkbox" name="monthlyReview" defaultChecked={s.monthlyReview} />
            </label>
          </section>

          <button className="button button-area" type="submit">
            Speichern
          </button>
        </form>

        <aside className="stack-lg">
          <section className="card stack">
            <h2 className="card-head-title">Rückblicke</h2>
            <p className="small muted">Wie ein Monat gelaufen ist: Essen, Gewicht, Training, Gewohnheiten und Geld auf einer Seite.</p>
            <Link className="button button-outline" href="/rueckblick">
              <CalendarRange aria-hidden /> Monatsrückblick öffnen
            </Link>
          </section>

          <section className="card stack">
            <h2 className="card-head-title">Woanders eingestellt</h2>
            <p className="small">
              <Link href="/alerts">Kalorien-Coach und Alerts</Link> – wann sich der Bot meldet und bei welchen Schwellen
            </p>
            <p className="small">
              <Link href="/finanzen?tab=plan">Monatsplan und Budgets</Link>
            </p>
            <p className="small">
              <Link href="/essen">Kalorien- und Proteinziel</Link>
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
