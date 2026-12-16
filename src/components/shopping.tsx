import { ArrowDown, ArrowUp, X } from "lucide-react";
import { moveItemAction, removeItemAction, toggleItemAction } from "@/app/(app)/einkauf/actions";
import type { shoppingItems } from "@/db/schema";

type Item = typeof shoppingItems.$inferSelect;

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
