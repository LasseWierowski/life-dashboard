// Mistral-API: Embeddings (mistral-embed, 1024 Dimensionen) und Texterkennung (OCR).
// Ohne MISTRAL_API_KEY ist beides aus; Volltextsuche funktioniert trotzdem.
const API = "https://api.mistral.ai/v1";
export const EMBED_MODEL = "mistral-embed";
export const OCR_MODEL = "mistral-ocr-latest";

export const hasMistral = () => Boolean(process.env.MISTRAL_API_KEY);

async function post<T>(path: string, body: object): Promise<T> {
  const key = process.env.MISTRAL_API_KEY;
  if (!key) throw new Error("Mistral-Key fehlt");
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (res.ok) return res.json() as Promise<T>;
    // Rate-Limit oder Serverfehler: kurz warten und erneut versuchen
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await new Promise((r) => setTimeout(r, attempt * 2000));
      continue;
    }
    const text = await res.text().catch(() => "");
    throw new Error(`Mistral ${path}: ${res.status} ${text.slice(0, 200)}`);
  }
}

export async function embed(texts: string[]): Promise<number[][]> {
  if (!texts.length) return [];
  const res = await post<{ data: { index: number; embedding: number[] }[] }>("/embeddings", { model: EMBED_MODEL, input: texts });
  return res.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

/** Text aus PDF oder Bild per Mistral OCR (als Markdown). */
export async function ocr(buffer: Buffer, mime: string): Promise<string> {
  const dataUrl = `data:${mime};base64,${buffer.toString("base64")}`;
  const document = mime === "application/pdf" ? { type: "document_url", document_url: dataUrl } : { type: "image_url", image_url: dataUrl };
  const res = await post<{ pages: { markdown: string }[] }>("/ocr", { model: OCR_MODEL, document });
  return res.pages.map((p) => p.markdown).join("\n\n").trim();
}
