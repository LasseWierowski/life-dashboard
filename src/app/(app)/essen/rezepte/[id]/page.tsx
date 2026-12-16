import { ArrowLeft, Camera, ChefHat, ListPlus, Minus, Plus, Trash2, Utensils } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addRecipeItemAction,
  deleteRecipeAction,
  logRecipeAction,
  recipePhotoAction,
  recipeToListAction,
  removeRecipeItemAction,
  updateRecipeAction,
  updateRecipeItemAction,
} from "@/app/(app)/essen/actions";
import { fmt } from "@/components/nutrition";
import { CardHead, PageHead } from "@/components/page-head";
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
      <Link href="/essen#rezepte" className="back inline-icon">
        <ArrowLeft aria-hidden /> Essen
      </Link>
      <PageHead
        area="food"
        title={recipe.name}
        sub={`Pro Portion: ${fmt(per.kcal)} kcal · ${fmt(Math.round(per.protein))} g P · ${fmt(Math.round(per.carbs))} g KH · ${fmt(Math.round(per.fat))} g F`}
      />
      <div className="grid cols-main-side area-food">
      <div className="stack-lg">
      {recipe.imagePath && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/images/${recipe.imagePath}`} alt={recipe.name} className="recipe-photo" />
      )}
      <section className="card stack">
        <CardHead area="food" Icon={ChefHat} title="Zutaten umrechnen" />
        <div className="scaler">
          <Link href={step(-1)} className="icon-button scaler-btn" aria-label="Eine Portion weniger">
            <Minus aria-hidden />
          </Link>
          <span>
            <strong>{fmt(n)}</strong> Portion{n === 1 ? "" : "en"}
          </span>
          <Link href={step(1)} className="icon-button scaler-btn" aria-label="Eine Portion mehr">
            <Plus aria-hidden />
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
          <button className="button button-small btn-icon" type="submit" disabled={!recipe.items.length}>
            <ListPlus aria-hidden /> Auf Einkaufsliste
          </button>
        </form>
      </section>

      </div>
      <aside className="stack-lg">
      <section className="card">
        <CardHead area="food" Icon={Utensils} title="Als Mahlzeit loggen" />
        <form action={logRecipeAction} className="inline-form">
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

      <section>
        <div className="card stack">
          <CardHead area="food" title={`Zutaten für ${fmt(recipe.servings)} Portion${recipe.servings === 1 ? "" : "en"}`} />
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
                    <button className="button-ghost" type="submit" aria-label={`Gramm für ${i.name} speichern`}>
                      g
                    </button>
                  </form>
                  <form action={removeRecipeItemAction}>
                    <input type="hidden" name="id" value={i.id} />
                    <button className="icon-button" aria-label={`${i.name} entfernen`}>
                      <Trash2 aria-hidden />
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

      <section className="card stack">
        <CardHead area="food" Icon={Camera} title="Foto" />
        <form action={recipePhotoAction} className="inline-form">
          <input type="hidden" name="id" value={id} />
          <input className="input" type="file" name="photo" accept="image/*" required aria-label="Foto wählen" />
          <button className="button button-small" type="submit">
            Hochladen
          </button>
        </form>
        {recipe.imagePath && (
          <form action={recipePhotoAction}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="remove" value="1" />
            <button className="button-ghost danger" type="submit">
              Foto entfernen
            </button>
          </form>
        )}
      </section>

      <details>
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
        <section className="card">
          <CardHead area="food" title="Zubereitung" />
          <p className="notes">{recipe.notes}</p>
        </section>
      )}
      </aside>
      </div>
    </>
  );
}
