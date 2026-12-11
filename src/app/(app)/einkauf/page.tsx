import Link from "next/link";
import { createListAction } from "@/app/(app)/einkauf/actions";
import { listLists } from "@/lib/shopping";
import { fmtShort } from "@/lib/time";

export default async function ShoppingPage() {
  const [active, archived] = await Promise.all([listLists(), listLists({ archived: true })]);

  return (
    <>
      <h1 className="page-title">Einkauf</h1>
      <p className="page-sub">{active.length ? `${active.length} Liste${active.length === 1 ? "" : "n"}` : "Noch keine Liste"}</p>

      <form action={createListAction} className="inline-form">
        <input className="input" name="name" placeholder="Neue Liste, z. B. Wocheneinkauf" required autoComplete="off" />
        <button className="button button-small" type="submit">
          Anlegen
        </button>
      </form>

      <section className="section">
        {active.length ? (
          <ul className="list card">
            {active.map((l, i) => (
              <li key={l.id} className="row">
                <Link href={`/einkauf/${l.id}`} className="row-main">
                  <span className="row-title">
                    {l.name}
                    {i === 0 && <span className="badge">aktuell</span>}
                  </span>
                  <span className="row-meta">
                    <span>{l.open ? `${l.open} offen` : l.total ? "alles erledigt" : "leer"}</span>
                    <span>bearbeitet {fmtShort(l.updatedAt)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card muted">Lege oben deine erste Liste an.</p>
        )}
      </section>

      {archived.length > 0 && (
        <details className="section">
          <summary className="section-title">Archiv ({archived.length})</summary>
          <ul className="list card">
            {archived.map((l) => (
              <li key={l.id} className="row">
                <Link href={`/einkauf/${l.id}`} className="row-main">
                  <span className="row-title">{l.name}</span>
                  <span className="row-meta">{l.total} Artikel</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
