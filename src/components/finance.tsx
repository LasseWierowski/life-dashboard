"use client";

import { setCategoryAction } from "@/app/(app)/finanzen/actions";

type Groups = { expense: string[]; saving: string[]; income: string[]; special: string[] };

/** Kategorie-Auswahl, speichert sofort beim Wechseln. */
export function CategorySelect({ id, value, groups, positive }: { id: number; value: string | null; groups: Groups; positive: boolean }) {
  return (
    <form action={setCategoryAction}>
      <input type="hidden" name="id" value={id} />
      <select
        name="category"
        defaultValue={value ?? ""}
        className={value ? undefined : "fin-missing"}
        aria-label="Kategorie"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        <option value="">Ohne Kategorie</option>
        {positive ? (
          <optgroup label="Einnahmen">
            {groups.income.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </optgroup>
        ) : (
          <>
            <optgroup label="Ausgaben">
              {groups.expense.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </optgroup>
            <optgroup label="Sparen">
              {groups.saving.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </optgroup>
          </>
        )}
        <optgroup label="Sonstiges">
          {groups.special.map((c) => (
            <option key={c}>{c}</option>
          ))}
          {/* Falls die Kategorie umbenannt oder gelöscht wurde, trotzdem anzeigen. */}
          {value && ![...groups.expense, ...groups.saving, ...groups.income, ...groups.special].includes(value) && <option>{value}</option>}
        </optgroup>
      </select>
    </form>
  );
}
