// Dateien im Upload-Volume (/app/uploads im Container). Pfade in der DB sind relativ dazu.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export const UPLOAD_DIR = process.env.UPLOAD_DIR ?? (process.env.NODE_ENV === "production" ? "/app/uploads" : path.join(process.cwd(), "uploads"));

export function resolveUpload(rel: string) {
  const abs = path.resolve(UPLOAD_DIR, rel);
  if (!abs.startsWith(path.resolve(UPLOAD_DIR) + path.sep)) throw new Error("Ungültiger Pfad");
  return abs;
}

export async function saveUpload(dir: string, name: string, data: Buffer | Uint8Array) {
  const rel = path.posix.join(dir, name);
  const abs = resolveUpload(rel);
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, data);
  return rel;
}

export const readUpload = (rel: string) => readFile(resolveUpload(rel));
export const removeUpload = (rel: string) => rm(resolveUpload(rel), { force: true });

/** Eindeutiger, dateisystemsicherer Name, Endung bleibt erhalten. */
export function uniqueName(original: string) {
  const ext = path.extname(original).toLowerCase().replace(/[^a-z0-9.]/g, "").slice(0, 10);
  return `${randomUUID()}${ext}`;
}
