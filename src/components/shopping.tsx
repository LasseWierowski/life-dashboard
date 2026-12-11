import { ArrowDown, ArrowUp, X } from "lucide-react";
import Link from "next/link";
import { moveItemAction, removeItemAction, toggleItemAction } from "@/app/(app)/einkauf/actions";
import type { shoppingItems } from "@/db/schema";
import { EmptyState } from "./illustrations";
import { CardHead } from "./page-head";

type Item = typeof shoppingItems.$inferSelect;
type ListWithItems = { id: number; name: string; open: number; items: Item[] };

const nf = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
export const fmtQty = (i: Pick<Item, "quantity" | "unit">) => [i.quantity != null ? nf.format(i.quantity) : null, i.unit].filter(Boolean).join(" ");

function CheckButton({ item }: { item: Item }) {
  return (
    <form action={toggleItemAction}>
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="checked" value={item.checked ? "1" : "0"} />
      <button className={`check${item.checked ? " checked" : ""}`} aria-label={item.checked ? `${item.name} wieder öffnen` : `${item.name} abhaken`} />
    </form>
  );
}

export function ItemRow({ item, first, last }: { item: Item; first?: boolean; last?: boolean }) {
  const qty = fmtQty(item);
  return (
    <li className="row">
      <CheckButton item={item} />
      <div className="row-main">
        <span className={item.checked ? "row-title done" : "row-title"}>{item.name}</span>
        {qty && <span className="row-meta">{qty}</span>}
      </div>
      {!item.checked && (
        <div className="row-actions">
          <form action={moveItemAction}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="dir" value="up" />
            <button className="icon-button" aria-label="Nach oben" disabled={first}><ArrowUp aria-hidden /></button>
          </form>
          <form action={moveItemAction}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="dir" value="down" />
            <button className="icon-button" aria-label="Nach unten" disabled={last}><ArrowDown aria-hidden /></button>
          </form>
        </div>
      )}
      <form action={removeItemAction}>
        <input type="hidden" name="id" value={item.id} />
        <button className="icon-button" aria-label={`${item.name} löschen`}><X aria-hidden /></button>
      </form>
    </li>
  );
}

/** Kleine Karte mit der aktuellen Liste: offene Artikel direkt abhakbar, Tippen öffnet die Liste. */
export function ShoppingWidget({ list }: { list: ListWithItems | null }) {
  if (!list) {
    return (
      <section className="card area-shop">
        <CardHead area="shop" title="Einkauf" />
        <EmptyState kind="shop" title="Keine Einkaufsliste">
          <Link href="/einkauf">Liste anlegen</Link>
        </EmptyState>
      </section>
    );
  }
  const open = list.items.filter((i) => !i.checked);
  const shown = open.slice(0, 4);
  return (
    <section className="card area-shop">
      <CardHead area="shop" title={list.name}>
        <Link href={`/einkauf/${list.id}`}>{open.length ? `${open.length} offen →` : "öffnen →"}</Link>
      </CardHead>
      {shown.length > 0 ? (
        <ul className="list">
          {shown.map((i) => (
            <li key={i.id} className="row row-compact">
              <CheckButton item={i} />
              <Link href={`/einkauf/${list.id}`} className="row-main">
                <span className="row-title">
                  {i.name}
                  {fmtQty(i) && <span className="muted"> · {fmtQty(i)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState kind="shop" title="Alles im Wagen" />
      )}
      {open.length > shown.length && (
        <Link href={`/einkauf/${list.id}`} className="widget-more muted">
          + {open.length - shown.length} weitere
        </Link>
      )}
    </section>
  );
}
