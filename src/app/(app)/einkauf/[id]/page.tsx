import Link from "next/link";
import { notFound } from "next/navigation";
import { addItemAction, archiveListAction, clearCheckedAction, deleteListAction, renameListAction } from "@/app/(app)/einkauf/actions";
import { ItemRow } from "@/components/shopping";
import { getList } from "@/lib/shopping";

export default async function ListPage({ params }: { params: Promise<{ id: string }> }) {
  const list = await getList(Number((await params).id));
  if (!list) notFound();
  const open = list.items.filter((i) => !i.checked);
  const checked = list.items.filter((i) => i.checked);

  return (
    <>
      <Link href="/einkauf" className="back">
        ← Einkauf
      </Link>
      <h1 className="page-title">{list.name}</h1>
      <p className="page-sub">
        {list.archived ? "Archiviert · " : ""}
        {open.length} offen{checked.length ? `, ${checked.length} erledigt` : ""}
      </p>

      {!list.archived && (
        <form action={addItemAction} className="card add-item">
          <input type="hidden" name="listId" value={list.id} />
          <input className="input add-item-name" name="name" placeholder="Artikel…" required autoComplete="off" aria-label="Artikel" />
          <input className="input add-item-qty" name="quantity" inputMode="decimal" placeholder="Menge" autoComplete="off" aria-label="Menge" />
          <input className="input add-item-unit" name="unit" placeholder="Einheit" autoComplete="off" aria-label="Einheit" list="units" />
          <datalist id="units">
            <option value="Stück" />
            <option value="g" />
            <option value="kg" />
            <option value="ml" />
            <option value="l" />
            <option value="Pack" />
            <option value="Dose" />
            <option value="Flasche" />
          </datalist>
          <button className="button add-item-button" type="submit">
            Hinzufügen
          </button>
        </form>
      )}

      <section className="section">
        {open.length ? (
          <ul className="list card">
            {open.map((i, k) => (
              <ItemRow key={i.id} item={i} first={k === 0} last={k === open.length - 1} />
            ))}
          </ul>
        ) : (
          <p className="card muted">{checked.length ? "Alles im Wagen." : "Noch keine Artikel."}</p>
        )}
      </section>

      {checked.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">Erledigt</h2>
            <form action={clearCheckedAction}>
              <input type="hidden" name="listId" value={list.id} />
              <button className="button-ghost" type="submit">
                Abgehakte entfernen
              </button>
            </form>
          </div>
          <ul className="list card">
            {checked.map((i) => (
              <ItemRow key={i.id} item={i} />
            ))}
          </ul>
        </section>
      )}

      <details className="section">
        <summary className="section-title">Liste verwalten</summary>
        <div className="card stack">
          <form action={renameListAction} className="inline-form">
            <input type="hidden" name="id" value={list.id} />
            <input className="input" name="name" defaultValue={list.name} required aria-label="Name der Liste" />
            <button className="button button-small" type="submit">
              Umbenennen
            </button>
          </form>
          <form action={archiveListAction}>
            <input type="hidden" name="id" value={list.id} />
            <input type="hidden" name="archived" value={list.archived ? "0" : "1"} />
            <button className="button-ghost" type="submit">
              {list.archived ? "Wiederherstellen" : "Archivieren"}
            </button>
          </form>
          <form action={deleteListAction}>
            <input type="hidden" name="id" value={list.id} />
            <button className="button-ghost danger" type="submit">
              Liste löschen
            </button>
          </form>
        </div>
      </details>
    </>
  );
}
