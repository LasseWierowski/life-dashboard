import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import { WidgetEditor } from "@/components/widget-editor";
import { Widget, WidgetBody } from "@/components/widgets";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { widgetDef } from "@/lib/widgets";

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ anpassen?: string }> }) {
  const [, s, params] = await Promise.all([requireUser(), getSettings(), searchParams]);
  const editing = params.anpassen === "1";
  const date = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Berlin" }).format(new Date());

  return (
    <>
      <header className="page-head">
        <h1 className="page-title">{date}</h1>
        <Link className="button-outline" href={editing ? "/" : "/?anpassen=1"}>
          <LayoutGrid aria-hidden /> {editing ? "Fertig" : "Anpassen"}
        </Link>
      </header>

      {editing ? (
        <>
          <p className="lead">Sortiere die Kacheln, blende aus was du nicht brauchst. Die Reihenfolge gilt auch am Handy.</p>
          <WidgetEditor active={s.widgets} />
        </>
      ) : (
        <div className="widgets">
          {s.widgets.map((key, i) => {
            const def = widgetDef(key);
            return def ? (
              <Widget key={key} def={def} index={i}>
                <WidgetBody kind={key} />
              </Widget>
            ) : null;
          })}
          {s.widgets.length === 0 && (
            <p className="lead">
              Alle Kacheln sind ausgeblendet. <Link href="/?anpassen=1">Wieder einblenden</Link>
            </p>
          )}
        </div>
      )}
    </>
  );
}
