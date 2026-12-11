// Bilder: auf dem Server verkleinern und als WebP im Upload-Volume ablegen.
import sharp from "sharp";
import { saveUpload } from "./uploads";

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "image/avif"];

export async function toWebp(input: Buffer, maxWidth: number) {
  return sharp(input, { failOn: "none" }).rotate().resize({ width: maxWidth, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
}

export async function saveImage(dir: string, name: string, input: Buffer, maxWidth = 1200) {
  return saveUpload(dir, `${name}.webp`, await toWebp(input, maxWidth));
}

/** Produktbild von Open Food Facts einmal laden und lokal speichern (kein Hotlinking). */
export async function cacheRemoteImage(dir: string, name: string, url: string, maxWidth = 400) {
  const res = await fetch(url, { headers: { "user-agent": "LifeDashboard/1.0 (private)" }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Bild nicht ladbar (${res.status})`);
  return saveImage(dir, name, Buffer.from(await res.arrayBuffer()), maxWidth);
}
