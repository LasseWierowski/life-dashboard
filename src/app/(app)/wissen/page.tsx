import { File as FileIcon, FileImage, FileText, Folder, Inbox, NotebookPen, Plus, Search, Tag, TriangleAlert, Upload } from "lucide-react";
import Link from "next/link";
import { retryIndexAction } from "@/app/(app)/wissen/actions";
import { EmptyState } from "@/components/illustrations";
import { IndexStatus } from "@/components/knowledge-ui";
import { CardHead, PageHead } from "@/components/page-head";
import * as kn from "@/lib/knowledge";
import { fmtShort } from "@/lib/time";

type Search = { q?: string; tab?: string; tag?: string; ordner?: string; typ?: string; fehler?: string };

const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);
const fileIcon = (mime: string) => (mime.startsWith("image/") ? FileImage : mime === "application/pdf" || mime.includes("word") ? FileText : FileIcon);

export default async function KnowledgePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const tab = sp.tab === "dateien" ? "dateien" : "notizen";
  const filter = { tag: sp.tag, folder: sp.ordner };
  const type = sp.typ === "note" || sp.typ === "file" ? sp.typ : undefined;
  const [facets, stats, notes, files, search] = await Promise.all([
    kn.facets(),
    kn.indexStats(),
    tab === "notizen" && !q ? kn.listNotes(filter) : [],
    tab === "dateien" && !q ? kn.listFiles(filter) : [],
    q ? kn.searchKnowledge(q, { ...filter, type, limit: 20 }) : null,
  ]);
  const link = (patch: Partial<Search>) => {
    const p = new URLSearchParams(Object.entries({ q, tab, tag: sp.tag, ordner: sp.ordner, typ: sp.typ, ...patch }).filter(([, v]) => v) as [string, string][]);
    if (p.get("tab") === "notizen") p.delete("tab");
    return `/wissen${p.size ? `?${p}` : ""}`;
  };

  return (
    <>
      <PageHead area="know" title="Wissen" sub={`${stats.total ? `${stats.total} Textstücke` : "Notizen und Dokumente"}${stats.mistral ? ` · ${stats.embedded} semantisch indexiert` : ""}`}>
        <Link href="/wissen/notiz/neu" className="button-outline area-know">
          <Plus aria-hidden /> Notiz
        </Link>
      </PageHead>

      {!stats.mistral && (
        <p className="card notice area-know">
          <TriangleAlert aria-hidden />
          <span>
            <strong>Mistral-Key fehlt.</strong> Notizen und Dateien funktionieren, die Suche nutzt Volltext. Semantische Suche und Texterkennung für Bilder/Scans starten
            automatisch, sobald der Key eingetragen ist.
          </span>
        </p>
      )}
      {stats.errors > 0 && (
        <form action={retryIndexAction} className="card notice area-goals">
          <TriangleAlert aria-hidden />
          <span>{stats.errors} Einträge konnten nicht indexiert werden.</span>
          <button className="button-outline" type="submit">
            Erneut versuchen
          </button>
        </form>
      )}

      <div className="know-layout area-know">
        <aside className="know-filters">
          <div className="filter-group">
            <h3>Ordner</h3>
            <Link href={link({ ordner: undefined })} className="filter-link" aria-current={!sp.ordner ? "page" : undefined}>
              <Inbox aria-hidden /> Alle
            </Link>
            {facets.folders.map((f) => (
              <Link key={f} href={link({ ordner: f })} className="filter-link" aria-current={sp.ordner === f ? "page" : undefined}>
                <Folder aria-hidden /> {f}
              </Link>
            ))}
          </div>
          {facets.tags.length > 0 && (
            <div className="filter-group">
              <h3>Tags</h3>
              {facets.tags.slice(0, 20).map((t) => (
                <Link key={t.tag} href={link({ tag: sp.tag === t.tag ? undefined : t.tag })} className="filter-link" aria-current={sp.tag === t.tag ? "page" : undefined}>
                  <Tag aria-hidden /> {t.tag}
                  <span className="count">{t.count}</span>
                </Link>
              ))}
            </div>
          )}
        </aside>

        <div className="stack-lg">
          <form action="/wissen" className="search-box">
            <Search aria-hidden />
            <input name="q" defaultValue={q} placeholder={stats.mistral ? "Frag dein Wissen, z. B. „Wann läuft mein Ausweis ab?“" : "Notizen und Dokumente durchsuchen…"} autoComplete="off" aria-label="Wissen durchsuchen" />
            {sp.tag && <input type="hidden" name="tag" value={sp.tag} />}
            {sp.ordner && <input type="hidden" name="ordner" value={sp.ordner} />}
            <select name="typ" defaultValue={type ?? ""} aria-label="Typ">
              <option value="">Alles</option>
              <option value="note">Notizen</option>
              <option value="file">Dateien</option>
            </select>
            <button className="button button-small" type="submit">
              Suchen
            </button>
          </form>

          {search ? (
            <section className="card card-pad0">
              <CardHead area="know" Icon={Search} title={`${search.hits.length} Treffer für „${q}“`}>
                <span className="tag">{search.mode === "hybrid" ? "Hybrid: Volltext + semantisch" : "Volltext"}</span>
              </CardHead>
              {search.hits.length ? (
                <div style={{ marginTop: 8 }}>
                  {search.hits.map((h) => {
                    const Icon = h.type === "note" ? NotebookPen : FileText;
                    return (
                      <Link key={`${h.type}-${h.id}`} href={h.type === "note" ? `/wissen/notiz/${h.id}` : `/wissen/datei/${h.id}`} className="hit">
                        <span className="hit-title">
                          <Icon aria-hidden /> {h.title}
                        </span>
                        <span className="hit-snippet">{h.snippet}</span>
                        <span className="hit-meta">
                          <span>{h.type === "note" ? "Notiz" : "Datei"}</span>
                          {h.folder && <span>· {h.folder}</span>}
                          {h.match.map((m) => (
                            <span key={m} className="tag">
                              {m}
                            </span>
                          ))}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <EmptyState kind="notes" title="Nichts gefunden" />
              )}
            </section>
          ) : (
            <>
              <nav className="tabs">
                <Link href={link({ tab: "notizen" })} className="tab" aria-current={tab === "notizen" ? "page" : undefined}>
                  <NotebookPen aria-hidden /> Notizen
                </Link>
                <Link href={link({ tab: "dateien" })} className="tab" aria-current={tab === "dateien" ? "page" : undefined}>
                  <FileText aria-hidden /> Dateien
                </Link>
              </nav>

              {tab === "notizen" ? (
                notes.length ? (
                  <div className="note-cards">
                    {notes.map((n) => (
                      <Link key={n.id} href={`/wissen/notiz/${n.id}`} className="note-card">
                        <span className="note-card-title">
                          <NotebookPen aria-hidden />
                          {n.title}
                        </span>
                        {n.preview && <span className="note-card-text">{n.preview.replace(/[#*_`>]/g, "")}</span>}
                        {n.tags.length > 0 && (
                          <span className="tag-row">
                            {n.tags.slice(0, 4).map((t) => (
                              <span key={t} className="tag">
                                {t}
                              </span>
                            ))}
                          </span>
                        )}
                        <span className="note-card-foot">
                          <span>{n.folder ?? fmtShort(n.updatedAt)}</span>
                          <IndexStatus status={n.indexStatus} mistral={stats.mistral} />
                        </span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="card">
                    <EmptyState kind="notes" title="Noch keine Notizen">
                      <Link href="/wissen/notiz/neu">Erste Notiz schreiben</Link> oder oben „Notiz“ in der Schnellerfassung wählen.
                    </EmptyState>
                  </div>
                )
              ) : (
                <>
                  <form action="/api/files/upload" method="post" encType="multipart/form-data" className="card stack">
                    <CardHead area="know" Icon={Upload} title="Dateien hochladen" />
                    {sp.fehler && <p className="error">{sp.fehler}</p>}
                    <label className="dropzone">
                      <Upload aria-hidden />
                      <span>PDF, DOCX, Text, Markdown oder Bilder, bis 50 MB</span>
                      <input type="file" name="file" multiple required accept=".pdf,.docx,.txt,.md,image/*" />
                    </label>
                    <div className="field-row">
                      <input className="input" name="folder" placeholder="Ordner (optional)" defaultValue={sp.ordner ?? ""} list="folders" aria-label="Ordner" />
                      <input className="input" name="tags" placeholder="Tags, mit Komma" aria-label="Tags" />
                    </div>
                    <datalist id="folders">
                      {facets.folders.map((f) => (
                        <option key={f} value={f} />
                      ))}
                    </datalist>
                    <div className="field">
                      <label htmlFor="expiresAt">Läuft ab am (optional, Erinnerung 30 Tage vorher)</label>
                      <input className="input" type="date" id="expiresAt" name="expiresAt" />
                    </div>
                    <button className="button button-area" type="submit">
                      Hochladen
                    </button>
                  </form>
                  {files.length ? (
                    <ul className="list card">
                      {files.map((f) => {
                        const Icon = fileIcon(f.mime);
                        return (
                          <li key={f.id} className="row">
                            <span className="card-head-icon area-know">
                              <Icon aria-hidden />
                            </span>
                            <Link href={`/wissen/datei/${f.id}`} className="row-main">
                              <span className="row-title">{f.name}</span>
                              <span className="row-meta">
                                <span>{kn.ALLOWED_TYPES[f.mime] ?? f.mime}</span>
                                <span>{size(f.size)}</span>
                                {f.folder && <span>{f.folder}</span>}
                                {f.expiresAt && <span className="overdue">läuft ab {f.expiresAt.split("-").reverse().join(".")}</span>}
                                <IndexStatus status={f.indexStatus} mistral={stats.mistral} />
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="card">
                      <EmptyState kind="files" title="Noch keine Dateien" />
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
