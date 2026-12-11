import { findUploadLink } from "@/lib/knowledge";

export const metadata = { title: "Datei hochladen", robots: { index: false } };

export default async function UploadPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ ok?: string; fehler?: string }> }) {
  const { token } = await params;
  const { ok, fehler } = await searchParams;
  const link = ok ? null : await findUploadLink(token);
  return (
    <div className="login-wrap">
      <div className="card login-card stack">
        <h1 className="page-title">Datei hochladen</h1>
        {ok ? (
          <p>„{ok}“ ist im Life Dashboard gespeichert. Du kannst dieses Fenster schließen.</p>
        ) : link ? (
          <form action={`/api/upload/${token}`} method="post" encType="multipart/form-data" className="stack">
            <p className="muted">Einmal-Link, gültig bis {new Intl.DateTimeFormat("de-DE", { timeStyle: "short", timeZone: "Europe/Berlin" }).format(link.expiresAt)} Uhr. PDF, DOCX, Text, Markdown oder Bild, bis 50 MB.</p>
            {fehler && <p className="error">{fehler}</p>}
            <input className="input" type="file" name="file" required accept=".pdf,.docx,.txt,.md,image/*" />
            <button className="button" type="submit">
              Hochladen
            </button>
          </form>
        ) : (
          <p className="error">{fehler ?? "Dieser Link ist abgelaufen oder wurde schon benutzt."}</p>
        )}
      </div>
    </div>
  );
}
