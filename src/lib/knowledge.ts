// Wissen: Notizen und Dateien, in Textstücke zerlegt. Volltextsuche (deutsch) geht immer,
// Vektorsuche, sobald der Worker die Stücke mit mistral-embed eingebettet hat (hybride Suche per RRF).
import { createHash, randomBytes } from "node:crypto";
import { and, arrayContains, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { files, knowledgeChunks, notes, uploadLinks } from "@/db/schema";
import { embed, hasMistral, ocr } from "./mistral";
import { type Actor, audit, one } from "./services";
import { dayKey } from "./time";
import { readUpload, removeUpload, saveUpload, uniqueName } from "./uploads";

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const ALLOWED_TYPES: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "text/plain": "Text",
  "text/markdown": "Markdown",
  "image/jpeg": "Bild",
  "image/png": "Bild",
  "image/webp": "Bild",
  "image/gif": "Bild",
  "image/heic": "Bild",
};

/** Typ aus MIME oder Dateiendung (Browser schicken .md oft als application/octet-stream). */
export function detectMime(name: string, mime: string) {
  if (ALLOWED_TYPES[mime]) return mime;
  const ext = name.toLowerCase().split(".").pop();
  const byExt: Record<string, string> = {
    pdf: "application/pdf",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    txt: "text/plain",
    md: "text/markdown",
    markdown: "text/markdown",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    heic: "image/heic",
  };
  return ext && byExt[ext] ? byExt[ext] : null;
}

// Zerlegen: ~800 Tokens (≈ 3.200 Zeichen) pro Stück, ~100 Tokens Überlappung, an Absätzen getrennt.
const CHUNK_CHARS = 3200;
const OVERLAP_CHARS = 400;

export function chunkText(text: string): string[] {
  const clean = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  if (clean.length <= CHUNK_CHARS) return [clean];
  const parts = clean.split(/\n\n/).flatMap((p) => (p.length > CHUNK_CHARS ? p.match(new RegExp(`[\\s\\S]{1,${CHUNK_CHARS}}(?=\\s|$)|[\\s\\S]{1,${CHUNK_CHARS}}`, "g")) ?? [p] : [p]));
  const chunks: string[] = [];
  let cur = "";
  for (const p of parts) {
    if (cur && cur.length + p.length + 2 > CHUNK_CHARS) {
      chunks.push(cur.trim());
      cur = cur.slice(-OVERLAP_CHARS).replace(/^\S*\s/, "") + "\n\n" + p;
    } else cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}

async function writeChunks(target: { noteId: number } | { fileId: number }, title: string, text: string) {
  const where = "noteId" in target ? eq(knowledgeChunks.noteId, target.noteId) : eq(knowledgeChunks.fileId, target.fileId);
  await db.delete(knowledgeChunks).where(where);
  const pieces = chunkText(text);
  // Titel vor jedes Stück, damit Treffer und Embeddings den Kontext kennen
  const rows = (pieces.length ? pieces : [""]).map((p, i) => ({ ...target, chunkIndex: i, text: `${title}\n\n${p}`.trim() }));
  await db.insert(knowledgeChunks).values(rows);
  return rows.length;
}

// Notizen

export type NoteInput = { title: string; body?: string; tags?: string[]; folder?: string | null; goalId?: number | null; source?: string | null };

const normTags = (t?: string[]) => (t ? [...new Set(t.map((x) => x.trim().toLowerCase().replace(/^#/, "")).filter(Boolean))] : undefined);

export async function createNote(actor: Actor, input: NoteInput) {
  const [note] = await db.insert(notes).values({ ...input, tags: normTags(input.tags) ?? [] }).returning();
  await writeChunks({ noteId: note.id }, note.title, note.body);
  await audit(actor, "create", "note", note.id, { title: note.title, tags: note.tags });
  return note;
}

export async function updateNote(actor: Actor, id: number, patch: Partial<NoteInput>) {
  const note = one(
    await db
      .update(notes)
      .set({ ...patch, tags: normTags(patch.tags), updatedAt: new Date(), indexStatus: "pending", indexError: null })
      .where(eq(notes.id, id))
      .returning(),
    "Notiz",
  );
  await writeChunks({ noteId: id }, note.title, note.body);
  await audit(actor, "update", "note", id, { ...patch, body: patch.body !== undefined ? `${patch.body.length} Zeichen` : undefined });
  return note;
}

export async function deleteNote(actor: Actor, id: number) {
  const note = one(await db.delete(notes).where(eq(notes.id, id)).returning(), "Notiz");
  await audit(actor, "delete", "note", id, { title: note.title });
}

export const getNote = async (id: number) => (await db.select().from(notes).where(eq(notes.id, id)))[0] ?? null;

type Filter = { tag?: string; folder?: string; goalId?: number };

function filters(table: typeof notes | typeof files, f: Filter) {
  const c: SQL[] = [];
  if (f.tag) c.push(arrayContains(table.tags, [f.tag.toLowerCase()]));
  if (f.folder) c.push(eq(table.folder, f.folder));
  if (f.goalId) c.push(eq(table.goalId, f.goalId));
  return c.length ? and(...c) : undefined;
}

export const listNotes = (f: Filter & { limit?: number } = {}) =>
  db
    .select({
      id: notes.id,
      title: notes.title,
      tags: notes.tags,
      folder: notes.folder,
      goalId: notes.goalId,
      source: notes.source,
      indexStatus: notes.indexStatus,
      updatedAt: notes.updatedAt,
      preview: sql<string>`left(${notes.body}, 200)`,
    })
    .from(notes)
    .where(filters(notes, f))
    .orderBy(desc(notes.updatedAt))
    .limit(f.limit ?? 200);

// Dateien

async function extractText(buffer: Buffer, mime: string): Promise<string> {
  if (mime === "text/plain" || mime === "text/markdown") return buffer.toString("utf8");
  if (mime === "application/pdf") {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await pdfText(pdf, { mergePages: true });
    return text;
  }
  if (mime.includes("wordprocessingml")) {
    const mammoth = await import("mammoth");
    return (await mammoth.extractRawText({ buffer })).value;
  }
  return "";
}

/** Status ohne Text: Bilder und gescannte PDFs warten auf OCR (braucht Mistral-Key). */
const needsOcr = (mime: string) => mime === "application/pdf" || mime.startsWith("image/");

export type FileInput = { name: string; mime: string; data: Buffer; folder?: string | null; tags?: string[]; goalId?: number | null; expiresAt?: string | null };

export async function createFile(actor: Actor, input: FileInput) {
  const mime = detectMime(input.name, input.mime);
  if (!mime) throw new Error("Dateityp nicht unterstützt (PDF, DOCX, TXT, MD oder Bild).");
  if (input.data.length > MAX_FILE_BYTES) throw new Error("Datei ist größer als 50 MB.");
  const path = await saveUpload(`files/${dayKey(new Date()).slice(0, 7)}`, uniqueName(input.name), input.data);
  let text = "";
  let error: string | null = null;
  try {
    text = (await extractText(input.data, mime)).trim();
  } catch (e) {
    error = `Text konnte nicht gelesen werden: ${(e as Error).message}`;
  }
  const status = text ? "pending" : needsOcr(mime) ? "ocr" : "none";
  const [file] = await db
    .insert(files)
    .values({
      name: input.name,
      mime,
      size: input.data.length,
      path,
      folder: input.folder || null,
      tags: normTags(input.tags) ?? [],
      goalId: input.goalId ?? null,
      expiresAt: input.expiresAt || null,
      text: text || null,
      indexStatus: status,
      indexError: error,
    })
    .returning();
  if (text) await writeChunks({ fileId: file.id }, file.name, text);
  await audit(actor, "create", "file", file.id, { name: file.name, mime, size: file.size });
  return file;
}

export async function updateFile(actor: Actor, id: number, patch: { name?: string; folder?: string | null; tags?: string[]; goalId?: number | null; expiresAt?: string | null }) {
  const values: Partial<typeof files.$inferInsert> = { ...patch, tags: normTags(patch.tags), updatedAt: new Date() };
  if (patch.expiresAt !== undefined) values.expiryRemindedAt = null;
  const file = one(await db.update(files).set(values).where(eq(files.id, id)).returning(), "Datei");
  if (patch.name && file.text) await writeChunks({ fileId: id }, file.name, file.text);
  await audit(actor, "update", "file", id, patch);
  return file;
}

export async function deleteFile(actor: Actor, id: number) {
  const file = one(await db.delete(files).where(eq(files.id, id)).returning(), "Datei");
  await removeUpload(file.path);
  await audit(actor, "delete", "file", id, { name: file.name });
}

export const getFile = async (id: number) => (await db.select().from(files).where(eq(files.id, id)))[0] ?? null;

export const listFiles = (f: Filter & { limit?: number } = {}) =>
  db
    .select({
      id: files.id,
      name: files.name,
      mime: files.mime,
      size: files.size,
      folder: files.folder,
      tags: files.tags,
      goalId: files.goalId,
      expiresAt: files.expiresAt,
      indexStatus: files.indexStatus,
      createdAt: files.createdAt,
    })
    .from(files)
    .where(filters(files, f))
    .orderBy(desc(files.createdAt))
    .limit(f.limit ?? 200);

/** Dateien, die in den nächsten `days` Tagen ablaufen (oder schon abgelaufen sind). */
export const expiringFiles = (days = 30) => {
  const until = dayKey(new Date(Date.now() + days * 86_400_000));
  return db
    .select({ id: files.id, name: files.name, expiresAt: files.expiresAt, expiryRemindedAt: files.expiryRemindedAt })
    .from(files)
    .where(and(isNotNull(files.expiresAt), lte(files.expiresAt, until), gte(files.expiresAt, dayKey(new Date(Date.now() - 7 * 86_400_000)))))
    .orderBy(asc(files.expiresAt));
};

export async function markExpiryReminded(ids: number[]) {
  if (ids.length) await db.update(files).set({ expiryRemindedAt: new Date() }).where(inArray(files.id, ids));
}

/** Ordner und Tags für Filter. */
export async function facets() {
  const [folders, tagRows] = await Promise.all([
    db.execute<{ folder: string }>(sql`select distinct folder from (select folder from notes union select folder from files) x where folder is not null order by 1`),
    db.execute<{ tag: string; n: number }>(sql`select tag, count(*)::int as n from (select unnest(tags) tag from notes union all select unnest(tags) from files) x group by tag order by n desc, tag`),
  ]);
  return { folders: [...folders].map((r) => r.folder), tags: [...tagRows].map((r) => ({ tag: r.tag, count: Number(r.n) })) };
}

// Suche

export type SearchHit = {
  type: "note" | "file";
  id: number;
  title: string;
  snippet: string;
  score: number;
  tags: string[];
  folder: string | null;
  match: ("volltext" | "semantisch")[];
};

type ChunkRow = { id: number; note_id: number | null; file_id: number | null; snippet: string; rank: number };

function filterSql(f: Filter & { type?: "note" | "file" }) {
  const parts: SQL[] = [];
  if (f.type === "note") parts.push(sql`c.note_id is not null`);
  if (f.type === "file") parts.push(sql`c.file_id is not null`);
  if (f.tag) parts.push(sql`coalesce(n.tags, fl.tags) @> array[${f.tag.toLowerCase()}]::text[]`);
  if (f.folder) parts.push(sql`coalesce(n.folder, fl.folder) = ${f.folder}`);
  if (f.goalId) parts.push(sql`coalesce(n.goal_id, fl.goal_id) = ${f.goalId}`);
  return parts.length ? sql`and ${sql.join(parts, sql` and `)}` : sql``;
}

const joins = sql`from knowledge_chunks c left join notes n on n.id = c.note_id left join files fl on fl.id = c.file_id`;

/** Hybride Suche: Volltext (deutsch) + Vektor (falls Key und Embeddings da), zusammengeführt per Reciprocal Rank Fusion. */
export async function searchKnowledge(q: string, f: Filter & { type?: "note" | "file"; limit?: number } = {}) {
  const query = q.trim();
  if (!query) return { hits: [] as SearchHit[], mode: "leer" as const };
  const where = filterSql(f);
  const fts = await db.execute<ChunkRow>(sql`
    select c.id, c.note_id, c.file_id,
      ts_headline('german', c.text, websearch_to_tsquery('german', ${query}), 'MaxWords=30, MinWords=12, StartSel=«, StopSel=», MaxFragments=1') as snippet,
      ts_rank_cd(c.tsv, websearch_to_tsquery('german', ${query})) as rank
    ${joins}
    where (c.tsv @@ websearch_to_tsquery('german', ${query}) or coalesce(n.title, fl.name) ilike ${"%" + query + "%"}) ${where}
    order by rank desc limit 40`);

  let vec: ChunkRow[] = [];
  let semantic = false;
  if (hasMistral()) {
    try {
      const [v] = await embed([query]);
      const literal = `[${v.join(",")}]`;
      vec = [
        ...(await db.execute<ChunkRow>(sql`
          select c.id, c.note_id, c.file_id, left(c.text, 280) as snippet, 1 - (c.embedding <=> ${literal}::vector) as rank
          ${joins}
          where c.embedding is not null ${where}
          order by c.embedding <=> ${literal}::vector limit 40`)),
      ].filter((r) => Number(r.rank) > 0.55);
      semantic = true;
    } catch {
      semantic = false;
    }
  }

  // RRF pro Quelle (Notiz/Datei), bester Ausschnitt gewinnt
  const bySource = new Map<string, { type: "note" | "file"; id: number; score: number; snippet: string; match: Set<"volltext" | "semantisch"> }>();
  const add = (rows: ChunkRow[], kind: "volltext" | "semantisch") =>
    rows.forEach((r, i) => {
      const type = r.note_id ? "note" : "file";
      const id = (r.note_id ?? r.file_id)!;
      const key = `${type}:${id}`;
      const cur = bySource.get(key) ?? { type, id, score: 0, snippet: r.snippet, match: new Set() };
      cur.score += 1 / (60 + i);
      if (kind === "volltext" && !cur.match.has("volltext")) cur.snippet = r.snippet;
      cur.match.add(kind);
      bySource.set(key, cur);
    });
  add([...fts], "volltext");
  add(vec, "semantisch");
  const ranked = [...bySource.values()].sort((a, b) => b.score - a.score).slice(0, f.limit ?? 10);

  const noteIds = ranked.filter((r) => r.type === "note").map((r) => r.id);
  const fileIds = ranked.filter((r) => r.type === "file").map((r) => r.id);
  const [ns, fs] = await Promise.all([
    noteIds.length ? db.select({ id: notes.id, title: notes.title, tags: notes.tags, folder: notes.folder }).from(notes).where(inArray(notes.id, noteIds)) : [],
    fileIds.length ? db.select({ id: files.id, title: files.name, tags: files.tags, folder: files.folder }).from(files).where(inArray(files.id, fileIds)) : [],
  ]);
  const meta = new Map([...ns.map((n) => [`note:${n.id}`, n] as const), ...fs.map((x) => [`file:${x.id}`, x] as const)]);
  const hits: SearchHit[] = ranked.flatMap((r) => {
    const m = meta.get(`${r.type}:${r.id}`);
    if (!m) return [];
    const snippet = r.snippet.startsWith(m.title) ? r.snippet.slice(m.title.length).trim() : r.snippet;
    return [{ type: r.type, id: r.id, title: m.title, snippet: snippet.replace(/\s+/g, " ").slice(0, 300), score: Math.round(r.score * 1000) / 1000, tags: m.tags, folder: m.folder, match: [...r.match] }];
  });
  return { hits, mode: semantic ? ("hybrid" as const) : ("volltext" as const) };
}

// Indexierung (Worker)

/** Bettet bis zu `limit` Stücke ohne Embedding ein und setzt danach die Status. Liefert die Anzahl. */
export async function embedPending(limit = 64) {
  if (!hasMistral()) return 0;
  const rows = await db.select({ id: knowledgeChunks.id, text: knowledgeChunks.text }).from(knowledgeChunks).where(isNull(knowledgeChunks.embedding)).orderBy(asc(knowledgeChunks.id)).limit(limit);
  for (let i = 0; i < rows.length; i += 16) {
    const batch = rows.slice(i, i + 16);
    const vectors = await embed(batch.map((r) => r.text.slice(0, 12_000)));
    for (const [k, r] of batch.entries()) await db.update(knowledgeChunks).set({ embedding: vectors[k] }).where(eq(knowledgeChunks.id, r.id));
  }
  await db.execute(sql`update notes n set index_status = 'done', index_error = null where index_status <> 'done' and not exists (select 1 from knowledge_chunks c where c.note_id = n.id and c.embedding is null)`);
  await db.execute(sql`update files f set index_status = 'done', index_error = null where index_status in ('pending', 'error') and text is not null and not exists (select 1 from knowledge_chunks c where c.file_id = f.id and c.embedding is null)`);
  return rows.length;
}

export async function markIndexError(message: string) {
  await db.execute(sql`update notes n set index_status = 'error', index_error = ${message} where index_status = 'pending'`);
  await db.execute(sql`update files f set index_status = 'error', index_error = ${message} where index_status = 'pending'`);
}

/** Texterkennung für Bilder und gescannte PDFs (eine Datei pro Aufruf). */
export async function ocrPending() {
  if (!hasMistral()) return 0;
  const [file] = await db.select().from(files).where(eq(files.indexStatus, "ocr")).orderBy(asc(files.id)).limit(1);
  if (!file) return 0;
  try {
    const text = await ocr(await readUpload(file.path), file.mime);
    await db.update(files).set({ text: text || null, indexStatus: text ? "pending" : "none", indexError: null }).where(eq(files.id, file.id));
    if (text) await writeChunks({ fileId: file.id }, file.name, text);
  } catch (e) {
    await db.update(files).set({ indexStatus: "error", indexError: `OCR: ${(e as Error).message}` }).where(eq(files.id, file.id));
  }
  return 1;
}

/** Nach Fehlern (z. B. ungültiger Key) alles erneut versuchen. */
export async function retryFailed() {
  await db.execute(sql`update notes set index_status = 'pending', index_error = null where index_status = 'error'`);
  await db.execute(sql`update files set index_status = case when text is null then 'ocr' else 'pending' end, index_error = null where index_status = 'error'`);
}

export async function indexStats() {
  const [row] = await db.execute<{ total: number; embedded: number; ocr: number; errors: number }>(sql`
    select (select count(*) from knowledge_chunks)::int total,
      (select count(*) from knowledge_chunks where embedding is not null)::int embedded,
      (select count(*) from files where index_status = 'ocr')::int ocr,
      ((select count(*) from notes where index_status = 'error') + (select count(*) from files where index_status = 'error'))::int errors`);
  return { ...row, mistral: hasMistral() };
}

// Einmal-Upload-Links (für MCP: Datei vom Handy/Rechner hochladen, ohne Login)

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function createUploadLink(actor: Actor, opts: { folder?: string | null; tags?: string[]; minutes?: number } = {}) {
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + (opts.minutes ?? 30) * 60_000);
  await db.insert(uploadLinks).values({ tokenHash: hashToken(token), folder: opts.folder ?? null, tags: normTags(opts.tags) ?? [], expiresAt });
  await audit(actor, "create", "upload_link", null, { folder: opts.folder, minutes: opts.minutes ?? 30 });
  return { token, expiresAt };
}

export async function findUploadLink(token: string) {
  const [link] = await db.select().from(uploadLinks).where(eq(uploadLinks.tokenHash, hashToken(token)));
  if (!link || link.usedAt || link.expiresAt < new Date()) return null;
  return link;
}

/** Link atomar verbrauchen; nur der erste Upload gewinnt. */
export async function consumeUploadLink(token: string) {
  const [link] = await db
    .update(uploadLinks)
    .set({ usedAt: new Date() })
    .where(and(eq(uploadLinks.tokenHash, hashToken(token)), isNull(uploadLinks.usedAt), gte(uploadLinks.expiresAt, new Date())))
    .returning();
  return link ?? null;
}

export async function attachUploadLink(token: string, fileId: number) {
  await db.update(uploadLinks).set({ fileId }).where(eq(uploadLinks.tokenHash, hashToken(token)));
}
