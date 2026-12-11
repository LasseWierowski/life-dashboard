import { getCurrentUser } from "@/lib/auth";
import { createFile } from "@/lib/knowledge";

const tagsOf = (v: FormDataEntryValue | null) => String(v ?? "").split(",").map((t) => t.trim()).filter(Boolean);

// Relative Weiterleitung: hinter Caddy kennt req.url nur den internen Host (localhost:3000).
const seeOther = (location: string) => new Response(null, { status: 303, headers: { location } });

/** Upload aus der Wissen-Seite (Formular, mehrere Dateien möglich). */
export async function POST(req: Request) {
  if (!(await getCurrentUser())) return Response.json({ error: "Nicht angemeldet" }, { status: 401 });
  const form = await req.formData();
  const uploads = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!uploads.length) return seeOther("/wissen?tab=dateien");
  const ids: number[] = [];
  try {
    for (const f of uploads) {
      const file = await createFile("ui", {
        name: f.name,
        mime: f.type,
        data: Buffer.from(await f.arrayBuffer()),
        folder: String(form.get("folder") ?? "").trim() || null,
        tags: tagsOf(form.get("tags")),
        expiresAt: String(form.get("expiresAt") ?? "") || null,
      });
      ids.push(file.id);
    }
  } catch (e) {
    return seeOther(`/wissen?tab=dateien&fehler=${encodeURIComponent((e as Error).message)}`);
  }
  return seeOther(ids.length === 1 ? `/wissen/datei/${ids[0]}` : "/wissen?tab=dateien");
}
