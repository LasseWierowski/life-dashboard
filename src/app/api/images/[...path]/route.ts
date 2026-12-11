import { getCurrentUser } from "@/lib/auth";
import { readUpload } from "@/lib/uploads";

/** Bilder aus dem Upload-Volume (Rezeptfotos, Produktbilder). Nur WebP, nur angemeldet. */
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (!(await getCurrentUser())) return new Response("Nicht angemeldet", { status: 401 });
  const rel = (await params).path.join("/");
  if (!/^(recipes|foods|off)\/[\w.-]+\.webp$/.test(rel)) return new Response("Nicht gefunden", { status: 404 });
  try {
    const data = await readUpload(rel);
    return new Response(new Uint8Array(data), { headers: { "content-type": "image/webp", "cache-control": "private, max-age=86400" } });
  } catch {
    return new Response("Nicht gefunden", { status: 404 });
  }
}
