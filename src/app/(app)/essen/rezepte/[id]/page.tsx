import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addRecipeItemAction,
  deleteRecipeAction,
  logRecipeAction,
  recipeToListAction,
  removeRecipeItemAction,
  updateRecipeAction,
  updateRecipeItemAction,
} from "@/app/(app)/essen/actions";
import { fmt } from "@/components/nutrition";
import * as nut from "@/lib/nutrition";
import { listLists } from "@/lib/shopping";

export default async function RecipePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ portionen?: string }> }) {
  const id = Number((await params).id);
  const wanted = Number((await searchParams).portionen) || undefined;
  const recipe = await nut.getRecipe(id, wanted);
  if (!recipe) notFound();
  const [foods, lists] = await Promise.all([nut.listFoods(), listLists()]);
  const n = recipe.scaled.servings;
  const step = (d: number) => {
    const v = Math.max(1, Math.round(n + d));
    return v === recipe.servings ? `/essen/rezepte/${id}` : `/essen/rezepte/${id}?portionen=${v}`;
  };
  const per = recipe.perServing;

  return (
    <>
      <Link href="/essen#rezepte" className="back">
        ← Essen
      </Link>
      <h1 className="page-title">{recipe.name}</h1>
      <p className="page-sub">
        Pro Portion: {fmt(per.kcal)} kcal · {fmt(Math.round(per.protein))} g P · {fmt(Math.round(per.carbs))} g KH · {fmt(Math.round(per.fat))} g F
      </p>

      <section className="card stack">
        <div className="scaler">
          <Link href={step(-1)} className="icon-button scaler-btn" aria-label="Eine Portion weniger">
            −
          </Link>
          <span>
            <strong>{fmt(n)}</strong> Portion{n === 1 ? "" : "en"}
          </span>
          <Link href={step(1)} className="icon-button scaler-btn" aria-label="Eine Portion mehr">
            +
          </Link>
        </div>
        {recipe.scaled.items.length ? (
          <ul className="list">
            {recipe.scaled.items.map((i, k) => (
              <li key={k} className="row row-compact">
                <span className="row-main">{i.name}</span>
                <span className="muted">{fmt(i.grams)} g</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Noch keine Zutaten.</p>
        )}
        <p className="small muted">
          Gesamt: {fmt(recipe.scaled.total.kcal)} kcal · {fmt(Math.round(recipe.scaled.total.protein))} g Protein
        </p>
        <form action={recipeToListAction} className="inline-form">
          <input type="hidden" name="recipeId" value={id} />
          <input type="hidden" name="servings" value={n} />
          <select className="input" name="listId" aria-label="Einkaufsliste" defaultValue={lists[0]?.id ?? ""}>
            {lists.length === 0 && <option value="">Neue Einkaufsliste</option>}
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <button className="button button-small" type="submit" disabled={!recipe.items.length}>
            Zutaten auf Einkaufsliste
          </button>
        </form>
      </section>

      <section className="section">
        <h2 className="section-title">Als Mahlzeit loggen</h2>
        <form action={logRecipeAction} className="card inline-form">
          <input type="hidden" name="recipeId" value={id} />
          <input className="input input-grams" name="servings" inputMode="decimal" defaultValue={1} aria-label="Portionen" />
          <select className="input" name="slot" defaultValue={nut.defaultSlot()} aria-label="Mahlzeit">
            {nut.SLOTS.map((s) => (
              <option key={s} value={s}>
                {nut.SLOT_LABEL[s]}
              </option>
            ))}
          </select>
          <button className="button button-small" type="submit" disabled={!recipe.items.length}>
            Loggen
          </button>
        </form>
      </section>

      <section className="section">
        <h2 className="section-title">Zutaten für {fmt(recipe.servings)} Portion{recipe.servings === 1 ? "" : "en"}</h2>
        <div className="card stack">
          {recipe.items.length > 0 && (
            <ul className="list">
              {recipe.items.map((i) => (
                <li key={i.id} className="row row-compact">
                  <span className="row-main">
                    <span>{i.name}</span>
                    <span className="row-meta">{fmt(i.macros.kcal)} kcal</span>
                  </span>
                  <form action={updateRecipeItemAction} className="grams-form">
                    <input type="hidden" name="id" value={i.id} />
                    <input className="input input-grams" name="grams" inputMode="decimal" defaultValue={i.grams} aria-label={`Gramm ${i.name}`} />
                    <button className="button-ghost" type="submit">
                      g ✓
                    </button>
                  </form>
                  <form action={removeRecipeItemAction}>
                    <input type="hidden" name="id" value={i.id} />
                    <button className="icon-button" aria-label={`${i.name} entfernen`}>
                      ×
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <form action={addRecipeItemAction} className="inline-form">
            <input type="hidden" name="recipeId" value={id} />
            <select className="input" name="foodId" required aria-label="Lebensmittel" defaultValue="">
              <option value="" disabled>
                Zutat wählen…
              </option>
              {foods.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                  {f.brand ? ` (${f.brand})` : ""}
                </option>
              ))}
            </select>
            <input className="input input-grams" name="grams" inputMode="decimal" placeholder="g" required aria-label="Gramm" />
            <button className="button button-small" type="submit">
              +
            </button>
          </form>
          <p className="muted small">
            Fehlt eine Zutat? Unter <Link href="/essen#hinzufuegen">Essen → Hinzufügen</Link> suchen oder anlegen.
          </p>
        </div>
      </section>

      <details className="section">
        <summary className="section-title">Rezept bearbeiten</summary>
        <form action={updateRecipeAction} className="card stack">
          <input type="hidden" name="id" value={id} />
          <div className="field">
            <label htmlFor="r-name">Name</label>
            <input className="input" id="r-name" name="name" required defaultValue={recipe.name} />
          </div>
          <div className="field">
            <label htmlFor="r-servings">Portionen</label>
            <input className="input" id="r-servings" name="servings" inputMode="decimal" defaultValue={recipe.servings} />
          </div>
          <div className="field">
            <label htmlFor="r-notes">Zubereitung / Notizen</label>
            <textarea className="input" id="r-notes" name="notes" rows={4} defaultValue={recipe.notes ?? ""} />
          </div>
          <button className="button" type="submit">
            Speichern
          </button>
        </form>
        <form action={deleteRecipeAction}>
          <input type="hidden" name="id" value={id} />
          <button className="button-ghost danger" type="submit">
            Rezept löschen
          </button>
        </form>
      </details>

      {recipe.notes && (
        <section className="section">
          <h2 className="section-title">Zubereitung</h2>
          <p className="card notes">{recipe.notes}</p>
        </section>
      )}
    </>
  );
}
