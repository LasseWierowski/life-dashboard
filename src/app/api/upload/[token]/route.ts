import { attachUploadLink, consumeUploadLink, createFile } from "@/lib/knowledge";

// Relative Weiterleitung: hinter Caddy kennt req.url nur den internen Host (localhost:3000).
const seeOther = (location: string) => new Response(null, { status: 303, headers: { location } });

/** Upload über einen Einmal-Link (ohne Login). Der Link ist danach verbraucht. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = `/upload/${token}`;
  const back = (key: "ok" | "fehler", value: string) => seeOther(`${page}?${key}=${encodeURIComponent(value)}`);
  const form = await req.formData();
  const f = form.get("file");
  if (!(f instanceof File) || !f.size) {
    return back("fehler", "Bitte eine Datei wählen.");
  }
  const link = await consumeUploadLink(token);
  if (!link) {
    return back("fehler", "Dieser Link ist abgelaufen oder wurde schon benutzt.");
  }
  try {
    const file = await createFile("mcp", { name: f.name, mime: f.type, data: Buffer.from(await f.arrayBuffer()), folder: link.folder, tags: link.tags });
    await attachUploadLink(token, file.id);
    return back("ok", file.name);
  } catch (e) {
    return back("fehler", (e as Error).message);
  }
}
