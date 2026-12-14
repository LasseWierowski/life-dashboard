// KI-Agent für Telegram: Claude (ANTHROPIC_API_KEY) oder Mistral (MISTRAL_API_KEY).
// Nutzt dieselben Werkzeuge wie der MCP-Server. Lesen und Loggen (Essen, Gewicht, Gewohnheiten,
// Bargeld, Training) laufen direkt, alle anderen Änderungen brauchen ein „Ja“ per Button.
import Anthropic from "@anthropic-ai/sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentMessages, botPending } from "@/db/schema";
import { createMcpServer } from "./mcp";
import { berlinDay, fmtDay, fmtTime } from "./time";

export type Provider = "claude" | "mistral";
export type AgentImage = { data: string; mime: string };
export type AgentResult = { text: string; pending: { id: number; summary: string }[]; provider: Provider };

export function agentProvider(): Provider | null {
  const want = process.env.AGENT_PROVIDER;
  if (want === "off") return null;
  if (want === "mistral" && process.env.MISTRAL_API_KEY) return "mistral";
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  if (process.env.MISTRAL_API_KEY) return "mistral";
  return null;
}

const CLAUDE_MODEL = () => process.env.AGENT_MODEL || "claude-opus-5-5";
const MISTRAL_MODEL = () => process.env.MISTRAL_AGENT_MODEL || "mistral-medium-latest";
const DAILY_LIMIT = () => Number(process.env.AGENT_DAILY_LIMIT || 60);
const MAX_STEPS = 10;

// Werkzeuge (in-process MCP)

type McpTool = { name: string; description?: string; inputSchema: Record<string, unknown>; annotations?: { readOnlyHint?: boolean } };
let bridge: Promise<{ client: Client; tools: McpTool[] }> | null = null;

function mcp() {
  bridge ??= (async () => {
    const server = createMcpServer();
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: "telegram-agent", version: "1.0.0" });
    await client.connect(clientSide);
    const { tools } = await client.listTools();
    return { client, tools: tools as McpTool[] };
  })();
  return bridge;
}

/** Ohne Rückfrage erlaubt: alles Lesende (readOnlyHint) und das tägliche Loggen. */
const SAFE_WRITES = new Set(["meal_log", "weight_log", "habit_log", "cash_log", "workout_log"]);
export const isAutoTool = (t: McpTool | undefined) => !!t && (SAFE_WRITES.has(t.name) || t.annotations?.readOnlyHint === true);

const clip = (s: string, n = 12_000) => (s.length > n ? s.slice(0, n) + "\n… (gekürzt)" : s);

async function callTool(name: string, args: Record<string, unknown>) {
  const { client } = await mcp();
  const res = await client.callTool({ name, arguments: args });
  const text = ((res.content as { type: string; text?: string }[]) ?? []).map((c) => c.text ?? "").join("\n");
  if (res.isError) throw new Error(text || "Werkzeugfehler");
  return text;
}

function describe(name: string, args: Record<string, unknown>) {
  const pick = ["title", "name", "label", "starts_at", "due_at", "amount", "category", "symbol", "items", "id"];
  const parts = pick.filter((k) => args[k] != null).map((k) => `${k}: ${typeof args[k] === "object" ? JSON.stringify(args[k]).slice(0, 80) : String(args[k])}`);
  return `${name.replace(/_/g, " ")}${parts.length ? ` (${parts.join(", ")})` : ""}`.slice(0, 300);
}

async function runTool(name: string, args: Record<string, unknown>, pending: AgentResult["pending"]) {
  const { tools } = await mcp();
  if (!isAutoTool(tools.find((t) => t.name === name))) {
    const summary = describe(name, args);
    const [p] = await db.insert(botPending).values({ kind: "tool", payload: { name, args }, summary }).returning();
    pending.push({ id: p.id, summary });
    return "Nicht ausgeführt: Diese Änderung wartet auf Lasses Bestätigung per Button. Sag ihm in einem Satz, was du vorschlägst.";
  }
  try {
    return clip(await callTool(name, args));
  } catch (e) {
    return `Fehler: ${(e as Error).message}`;
  }
}

/** Führt eine bestätigte Änderung aus (Button „Ja“). */
export async function confirmPending(id: number, yes: boolean) {
  const [p] = await db.select().from(botPending).where(eq(botPending.id, id));
  if (!p || p.status !== "open") return "Schon erledigt.";
  if (!yes) {
    await db.update(botPending).set({ status: "cancelled" }).where(eq(botPending.id, id));
    return `Abgebrochen: ${p.summary}`;
  }
  const { name, args } = p.payload as { name: string; args: Record<string, unknown> };
  await db.update(botPending).set({ status: "done" }).where(eq(botPending.id, id));
  try {
    await callTool(name, args);
    return `Erledigt: ${p.summary}`;
  } catch (e) {
    return `Hat nicht geklappt: ${(e as Error).message}`;
  }
}

// Prompt und Verlauf

const SYSTEM = `Du bist Lasses persönlicher Assistent im Telegram-Bot seines Life Dashboards. Du sprichst Deutsch, duzt ihn und antwortest kurz (Telegram, meist 1 bis 5 Sätze, keine Tabellen, kein Markdown außer einfachen Aufzählungen mit •).

Was du kannst: Mit den Werkzeugen liest du sein Dashboard (Aufgaben, Termine, Ernährung, Gewicht, Training, Gewohnheiten, Finanzen, Aktien, Wissen) und trägst Dinge ein.

Ernährung: Lasse macht einen Lean Bulk (Muskelaufbau, Push/Pull/Legs). Viel zu essen fällt ihm schwer. Wenn er schreibt, was er gegessen hat, trag es mit meal_log ein: Suche zuerst mit recipe_list oder food_search nach einem passenden Rezept oder Lebensmittel. Gibt es keins, schätze kcal, Protein, Fett und Kohlenhydrate realistisch für eine normale deutsche Portion und nutze den Schnell-Eintrag (label + kcal + Makros). Danach sag ihm kurz, was eingetragen wurde und was heute noch fehlt (nutrition_day). Bei einem Foto von Essen: schätze die Portion, nenne deine Annahme und trag es ein. Bei einem Kassenbon: fasse ihn zusammen; Barzahlungen kannst du mit cash_log eintragen.

Regeln:
• Erfinde keine Daten. Wenn ein Werkzeug nichts liefert, sag das.
• Lesen und Loggen (Essen, Gewicht, Gewohnheiten, Bargeld, Training) darfst du direkt. Andere Änderungen (Aufgaben, Termine, Budgets, Löschen …) werden Lasse als Button zur Bestätigung gezeigt; ruf das Werkzeug trotzdem ganz normal auf.
• Zeiten sind Europe/Berlin. Geldbeträge in Euro mit Komma.
• Motivierend, aber ehrlich und ohne Floskeln.`;

function context(now = new Date()) {
  return `Jetzt: ${fmtDay(now)}, ${fmtTime(now)} Uhr.`;
}

async function history() {
  const since = new Date(Date.now() - 12 * 3600_000);
  const rows = (await db.select().from(agentMessages).where(gte(agentMessages.createdAt, since)).orderBy(desc(agentMessages.id)).limit(12)).reverse();
  while (rows.length && rows[0].role !== "user") rows.shift();
  // Rollen müssen sich abwechseln: aufeinanderfolgende gleiche Rollen zusammenfassen
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const r of rows) {
    const role = r.role === "assistant" ? "assistant" : "user";
    if (out.at(-1)?.role === role) out.at(-1)!.content += "\n" + r.content;
    else out.push({ role, content: r.content });
  }
  if (out.at(-1)?.role === "user") out.pop();
  return out;
}

export async function usedToday() {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(agentMessages)
    .where(and(eq(agentMessages.role, "user"), gte(agentMessages.createdAt, berlinDay().start)));
  return n;
}

// Claude

async function runClaude(text: string, image: AgentImage | undefined, past: Awaited<ReturnType<typeof history>>, pending: AgentResult["pending"]) {
  const client = new Anthropic();
  const { tools } = await mcp();
  const defs = tools.map((t) => {
    const { $schema: _s, ...schema } = t.inputSchema as Record<string, unknown>;
    void _s;
    return { name: t.name, description: (t.description ?? "").slice(0, 1000), input_schema: schema as Anthropic.Beta.BetaTool.InputSchema };
  });
  const userContent: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (image) userContent.push({ type: "image", source: { type: "base64", media_type: image.mime as "image/jpeg", data: image.data } });
  userContent.push({ type: "text", text: text || "Was siehst du auf dem Bild? Trag es passend ein." });
  const messages: Anthropic.Beta.BetaMessageParam[] = [...past.map((m) => ({ role: m.role, content: m.content })), { role: "user", content: userContent }];

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await client.beta.messages.create({
      model: CLAUDE_MODEL(),
      max_tokens: 8000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [
        { type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } },
        { type: "text", text: context() },
      ],
      tools: defs,
      messages,
    });
    if (res.stop_reason === "refusal") return "Dabei kann ich leider nicht helfen.";
    const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const out = res.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (res.stop_reason !== "tool_use" || !uses.length) return out || "Erledigt.";
    messages.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const u of uses) results.push({ type: "tool_result", tool_use_id: u.id, content: await runTool(u.name, (u.input ?? {}) as Record<string, unknown>, pending) });
    messages.push({ role: "user", content: results });
  }
  return "Das war mir zu verschachtelt. Frag mich bitte etwas genauer.";
}

// Mistral

type MistralMsg = { role: string; content: unknown; tool_calls?: { id: string; function: { name: string; arguments: string } }[]; tool_call_id?: string; name?: string };

async function mistralChat(body: object) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.MISTRAL_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (res.ok) return (await res.json()) as { choices: { message: MistralMsg; finish_reason: string }[] };
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise((r) => setTimeout(r, attempt * 2000));
      continue;
    }
    throw new Error(`Mistral: ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
  }
}

async function runMistral(text: string, image: AgentImage | undefined, past: Awaited<ReturnType<typeof history>>, pending: AgentResult["pending"]) {
  const { tools } = await mcp();
  const defs = tools.map((t) => ({ type: "function", function: { name: t.name, description: (t.description ?? "").slice(0, 1000), parameters: t.inputSchema } }));
  const content = image ? [{ type: "text", text: text || "Was siehst du auf dem Bild? Trag es passend ein." }, { type: "image_url", image_url: `data:${image.mime};base64,${image.data}` }] : text;
  const messages: MistralMsg[] = [{ role: "system", content: `${SYSTEM}\n\n${context()}` }, ...past, { role: "user", content }];
  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await mistralChat({ model: MISTRAL_MODEL(), messages, tools: defs, tool_choice: "auto", max_tokens: 2000 });
    const msg = res.choices[0].message;
    const calls = msg.tool_calls ?? [];
    if (!calls.length) return (typeof msg.content === "string" ? msg.content : "").trim() || "Erledigt.";
    messages.push({ role: "assistant", content: msg.content ?? "", tool_calls: calls });
    for (const c of calls) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(c.function.arguments || "{}");
      } catch {
        messages.push({ role: "tool", tool_call_id: c.id, name: c.function.name, content: "Fehler: Argumente waren kein gültiges JSON." });
        continue;
      }
      messages.push({ role: "tool", tool_call_id: c.id, name: c.function.name, content: await runTool(c.function.name, args, pending) });
    }
  }
  return "Das war mir zu verschachtelt. Frag mich bitte etwas genauer.";
}

// Einstieg

export async function runAgent(text: string, image?: AgentImage): Promise<AgentResult> {
  const provider = agentProvider();
  if (!provider) throw new Error("Kein KI-Key konfiguriert");
  if ((await usedToday()) >= DAILY_LIMIT()) return { text: `Tageslimit von ${DAILY_LIMIT()} KI-Anfragen erreicht. Befehle wie /rest oder /heute gehen weiter.`, pending: [], provider };
  const past = await history();
  const pending: AgentResult["pending"] = [];
  await db.insert(agentMessages).values({ role: "user", content: (image ? "[Foto] " : "") + (text || ""), provider });
  let reply: string;
  try {
    reply = provider === "claude" ? await runClaude(text, image, past, pending) : await runMistral(text, image, past, pending);
  } catch (e) {
    const err = e as Error & { status?: number };
    console.error("Agent:", err);
    reply =
      err.status === 401 || /401|invalid.*key/i.test(err.message)
        ? "Der KI-Key wird abgelehnt. Bitte prüfen."
        : /402|credit|billing|payment/i.test(err.message)
          ? "Die KI ist gerade nicht freigeschaltet (Guthaben oder Plan fehlt)."
          : "Die KI ist gerade nicht erreichbar. Versuch es gleich nochmal.";
  }
  await db.insert(agentMessages).values({ role: "assistant", content: reply, provider });
  return { text: reply, pending, provider };
}

/** Kurzer Text ohne Werkzeuge, z. B. ein Tipp für den Wochenrückblick. Gibt null zurück, wenn keine KI da ist. */
export async function aiText(prompt: string): Promise<string | null> {
  const provider = agentProvider();
  if (!provider) return null;
  try {
    if (provider === "claude") {
      const client = new Anthropic();
      const res = await client.beta.messages.create({
        model: CLAUDE_MODEL(),
        max_tokens: 4000,
        thinking: { type: "adaptive" },
        output_config: { effort: "low" },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: SYSTEM,
        messages: [{ role: "user", content: prompt }],
      });
      if (res.stop_reason === "refusal") return null;
      return res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim() || null;
    }
    const res = await mistralChat({ model: MISTRAL_MODEL(), messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }], max_tokens: 600 });
    return (typeof res.choices[0].message.content === "string" ? res.choices[0].message.content : "").trim() || null;
  } catch (e) {
    console.error("KI-Text:", e);
    return null;
  }
}
