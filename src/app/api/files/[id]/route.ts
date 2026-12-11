import { getCurrentUser } from "@/lib/auth";
import { getFile } from "@/lib/knowledge";
import { readUpload } from "@/lib/uploads";

/** Datei ausliefern: inline (Vorschau) oder mit ?download=1 als Download. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getCurrentUser())) return new Response("Nicht angemeldet", { status: 401 });
  const file = await getFile(Number((await params).id));
  if (!file) return new Response("Nicht gefunden", { status: 404 });
  const download = new URL(req.url).searchParams.has("download");
  const data = await readUpload(file.path);
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": file.mime.startsWith("text/") ? `${file.mime}; charset=utf-8` : file.mime,
      "content-length": String(data.length),
      "content-disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "cache-control": "private, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
}
