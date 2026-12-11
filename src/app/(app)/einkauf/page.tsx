import { Archive, ShoppingBasket } from "lucide-react";
import Link from "next/link";
import { createListAction } from "@/app/(app)/einkauf/actions";
import { EmptyState } from "@/components/illustrations";
import { PageHead } from "@/components/page-head";
import { listLists } from "@/lib/shopping";
import { fmtShort } from "@/lib/time";

export default async function ShoppingPage() {
  const [active, archived] = await Promise.all([listLists(), listLists({ archived: true })]);

  return (
    <>
      <PageHead area="shop" title="Einkauf" sub={active.length ? `${active.length} Liste${active.length === 1 ? "" : "n"}` : "Noch keine Liste"} />

      <form action={createListAction} className="inline-form">
        <input className="input" name="name" placeholder="Neue Liste, z. B. Wocheneinkauf" required autoComplete="off" />
        <button className="button button-small" type="submit">
          Anlegen
        </button>
      </form>

      <section className="section">
        {active.length ? (
          <div className="note-cards area-shop">
            {active.map((l, i) => (
              <Link key={l.id} href={`/einkauf/${l.id}`} className="note-card shop-card">
                <span className="note-card-title">
                  <ShoppingBasket aria-hidden />
                  {l.name}
                </span>
                <span className="shop-card-count">{l.open}</span>
                <span className="note-card-text">{l.open ? "offene Artikel" : l.total ? "alles erledigt" : "leer"}</span>
                <span className="note-card-foot">
                  <span>bearbeitet {fmtShort(l.updatedAt)}</span>
                  {i === 0 && <span className="tag">aktuell</span>}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="card">
            <EmptyState kind="shop" title="Noch keine Einkaufsliste">
              Lege oben deine erste Liste an.
            </EmptyState>
          </div>
        )}
      </section>

      {archived.length > 0 && (
        <details className="section">
          <summary className="section-title inline-icon">
            <Archive aria-hidden /> Archiv ({archived.length})
          </summary>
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
