import { CornerDownLeft } from "lucide-react";
import { quickCaptureAction } from "@/app/(app)/actions";
import { SearchButton } from "./command-palette";

/** Desktop-Kopfzeile: Datum, Schnellerfassung (Aufgabe / Einkauf / Notiz) und Suche. */
export function Topbar() {
  const date = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Berlin" }).format(new Date());
  return (
    <div className="topbar">
      <span className="topbar-date">{date}</span>
      <form action={quickCaptureAction} className="quick-capture">
        <select name="kind" aria-label="Art" defaultValue="task">
          <option value="task">Aufgabe</option>
          <option value="shop">Einkauf</option>
          <option value="note">Notiz</option>
        </select>
        <input name="text" placeholder="Schnell erfassen…" autoComplete="off" aria-label="Schnell erfassen" required />
        <button type="submit" aria-label="Speichern">
          <CornerDownLeft size={16} aria-hidden />
        </button>
      </form>
      <SearchButton />
    </div>
  );
}
