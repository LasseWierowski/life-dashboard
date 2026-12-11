import { ArrowLeft, Download, FileText, Info, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteFileAction, updateFileAction } from "@/app/(app)/wissen/actions";
import { IndexStatus } from "@/components/knowledge-ui";
import { CardHead, PageHead } from "@/components/page-head";
import { ALLOWED_TYPES, facets, getFile } from "@/lib/knowledge";
import { hasMistral } from "@/lib/mistral";
import { listGoals } from "@/lib/services";
import { fmtShort } from "@/lib/time";

const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);

export default async function FilePage({ params }: { params: Promise<{ id: string }> }) {
  const file = await getFile(Number((await params).id));
  if (!file) notFound();
  const [goals, f] = await Promise.all([listGoals("active"), facets()]);
  const src = `/api/files/${file.id}`;
  const isImage = file.mime.startsWith("image/");
  const isPdf = file.mime === "application/pdf";

  return (
    <>
      <Link href="/wissen?tab=dateien" className="back inline-icon">
        <ArrowLeft aria-hidden /> Dateien
      </Link>
      <PageHead area="know" title={file.name} sub={`${ALLOWED_TYPES[file.mime] ?? file.mime} · ${size(file.size)} · hochgeladen ${fmtShort(file.createdAt)}`}>
        <a href={`${src}?download=1`} className="button-outline area-know">
          <Download aria-hidden /> Download
        </a>
      </PageHead>

      <div className="grid cols-main-side area-know">
        <div className="stack-lg">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={file.name} className="file-preview file-preview-img" />
          ) : isPdf ? (
            <iframe src={src} title={file.name} className="file-preview file-preview-frame" />
          ) : null}
          {file.text && (
            <section className="card">
              <CardHead area="know" Icon={FileText} title={isImage || isPdf ? "Erkannter Text" : "Inhalt"} />
              <div className="file-text">{file.text.slice(0, 20000)}</div>
              {file.text.length > 20000 && <p className="muted small">… gekürzt, vollständig im Download.</p>}
            </section>
          )}
        </div>

        <aside className="stack-lg sticky-side">
          <form action={updateFileAction} className="card stack">
            <CardHead area="know" Icon={Info} title="Details" />
            <input type="hidden" name="id" value={file.id} />
            <div className="field">
              <label htmlFor="name">Name</label>
              <input className="input" id="name" name="name" defaultValue={file.name} required />
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="folder">Ordner</label>
                <input className="input" id="folder" name="folder" defaultValue={file.folder ?? ""} list="folders" />
              </div>
              <div className="field">
                <label htmlFor="expiresAt">Läuft ab</label>
                <input className="input" type="date" id="expiresAt" name="expiresAt" defaultValue={file.expiresAt ?? ""} />
              </div>
            </div>
            <datalist id="folders">
              {f.folders.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            <div className="field">
              <label htmlFor="tags">Tags (mit Komma)</label>
              <input className="input" id="tags" name="tags" defaultValue={file.tags.join(", ")} />
            </div>
            <div className="field">
              <label htmlFor="goalId">Goal</label>
              <select className="input" id="goalId" name="goalId" defaultValue={file.goalId ?? ""}>
                <option value="">Kein Goal</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>
            <p className="small">
              <IndexStatus status={file.indexStatus} mistral={hasMistral()} />
              {file.indexError && <span className="muted"> · {file.indexError}</span>}
            </p>
            {file.expiresAt && <p className="muted small">Erinnerung per Telegram 30 Tage vor Ablauf.</p>}
            <button className="button button-area" type="submit">
              Speichern
            </button>
            <button className="button-ghost danger inline-icon" type="submit" formAction={deleteFileAction}>
              <Trash2 aria-hidden /> Datei löschen
            </button>
          </form>
        </aside>
      </div>
    </>
  );
}
