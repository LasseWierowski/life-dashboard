// Telegram in beide Richtungen: Befehle, Schnell-Buttons und (mit KI-Key) freier Text und Fotos.
// Läuft im Worker per Long-Polling. Nur der verknüpfte Chat wird beantwortet.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { agentProvider, confirmPending, runAgent } from "./agent";
import { coachStatus, pauseCoach, setCoach, suggestionButtons, weeklyReview } from "./coach";
import * as fit from "./fitness";
import * as fin from "./finance";
import { addDays, weekStart, weekToShopping, proposeWeek } from "./mealplan";
import { cashMonth, listWatch, logCash, refreshQuotes } from "./money";
import * as nut from "./nutrition";
import { completeTask, createTask, todayOverview } from "./services";
import { type Buttons, getChatId, keyboard, sendChat, tg } from "./telegram";
import { dayKey, fmtTime } from "./time";

const OFFSET_KEY = "telegram_offset";
const fmtN = (n: number) => new Intl.NumberFormat("de-DE").format(Math.round(n));
const kg = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
const eur = (n: number) => new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(n);
const num = (s: string) => Number(s.replace(",", "."));

export const COMMANDS = [
  { command: "heute", description: "Tagesüberblick" },
  { command: "rest", description: "Was heute noch fehlt, mit Vorschlägen" },
  { command: "essen", description: "Schnell-Eintrag: /essen 600 Döner 30p" },
  { command: "gewicht", description: "Gewicht eintragen: /gewicht 72,4" },
  { command: "bar", description: "Barausgabe: /bar 12 Döner" },
  { command: "training", description: "Nächstes Training mit Zielgewichten" },
  { command: "satz", description: "Satz loggen: /satz Bankdrücken 3x8 60" },
  { command: "gewohnheiten", description: "Wasser, Schlaf, Schritte abhaken" },
  { command: "aufgabe", description: "Neue Aufgabe: /aufgabe Text" },
  { command: "erledigt", description: "Aufgaben von heute abhaken" },
  { command: "geld", description: "Finanzen diesen Monat" },
  { command: "aktien", description: "Watchlist mit Kursen" },
  { command: "woche", description: "Wochenrückblick und Planung" },
  { command: "pause", description: "Coach heute ruhig stellen" },
  { command: "hilfe", description: "Alle Befehle" },
];

const HELP = () =>
  [
    "Das kann ich:",
    ...COMMANDS.map((c) => `/${c.command} – ${c.description}`),
    "",
    "Ohne Befehl: Eine Zahl wie 72,4 trage ich als Gewicht ein, „+600 Döner“ als Essen.",
    agentProvider() ? "Alles andere beantwortet die KI, auch Fotos von Essen oder Kassenbons." : "Mit einem KI-Key verstehe ich auch freien Text und Fotos.",
  ].join("\n");

// Antworten

async function restText() {
  const s = await coachStatus();
  const d = s.day;
  const ideas = await nut.suggestions(d.remaining, 4);
  const lines = [`Heute: ${fmtN(d.totals.kcal)} von ${fmtN(d.target.kcal)} kcal, ${Math.round(d.totals.protein)} von ${d.target.protein} g Protein.`];
  if (d.remaining.kcal <= 0 && d.remaining.protein <= 0) lines.push("Alles drin. Stark!");
  else lines.push(`Noch offen: ${fmtN(d.remaining.kcal)} kcal, ${Math.round(d.remaining.protein)} g Protein.${s.behind > 150 ? ` Du liegst ${fmtN(s.behind)} kcal hinter der Kurve.` : " Du bist im Plan."}`);
  if (ideas.length) lines.push("", "Antippen zum Eintragen:");
  return { text: lines.join("\n"), buttons: suggestionButtons(ideas) };
}

async function todayText() {
  const [o, d, habits] = await Promise.all([todayOverview(), nut.nutritionDay(), fit.habitsToday()]);
  const lines = ["Heute"];
  if (o.events.length) lines.push(...o.events.map((e) => `• ${e.allDay ? "ganztägig" : fmtTime(e.startsAt)} ${e.title}`));
  const open = [...o.overdue, ...o.dueToday];
  if (open.length) lines.push(`Aufgaben (${open.length}): ${open.slice(0, 6).map((t) => t.title).join(", ")}`);
  lines.push(`Essen: ${fmtN(d.totals.kcal)}/${fmtN(d.target.kcal)} kcal, ${Math.round(d.totals.protein)}/${d.target.protein} g Protein`);
  if (habits.length) lines.push(`Gewohnheiten: ${habits.map((h) => `${h.name} ${fit.fmtHabit(h, h.value)}`).join(", ")}`);
  return lines.join("\n");
}

async function habitsMessage() {
  const hs = await fit.habitsToday();
  if (!hs.length) return { text: "Keine Gewohnheiten angelegt.", buttons: [] as Buttons };
  const text = ["Gewohnheiten heute", ...hs.map((h) => `${h.done ? "✓" : "○"} ${h.name}: ${fit.fmtHabit(h, h.value)}${h.remindAt ? ` · ab ${h.remindAt} Uhr` : ""}${h.streak > 1 ? ` · ${h.streak} Tage in Folge` : ""}`)].join("\n");
  const buttons: Buttons = hs.map((h) => [{ text: h.unit ? `${h.name} +${kg(h.step)} ${h.unit}` : `${h.name} ✓`, data: `h:${h.id}` }]);
  return { text, buttons };
}

async function trainingMessage(type?: string) {
  const t = type && ["push", "pull", "legs"].includes(type) ? (type as "push" | "pull" | "legs") : undefined;
  const plan = await fit.workoutPlan(t);
  const lines = [`${plan.label}-Tag`, ...plan.exercises.map((e) => `• ${e.exercise} ${e.sets}×${e.reps}${e.hint ? ` – ${e.hint}` : ""}`), "", "Sätze loggen: /satz Bankdrücken 3x8 60 (mehrere Zeilen gehen auch)."];
  const buttons: Buttons = [(["push", "pull", "legs"] as const).filter((x) => x !== plan.type).map((x) => ({ text: fit.WORKOUT_LABEL[x], data: `tr:${x}` }))];
  return { text: lines.join("\n"), buttons };
}

async function moneyText() {
  const [o, cash] = await Promise.all([fin.monthOverview(), cashMonth()]);
  const lines = [`Finanzen ${o.month.split("-").reverse().join("/")}`, `Rein ${eur(o.inflow)}, raus ${eur(o.outflow)}, gespart ${eur(o.savedActual)}.`];
  for (const b of o.budgets.filter((x) => x.kind === "expense" && x.monthly > 0)) lines.push(`• ${b.name}: ${eur(b.actual)} / ${eur(b.monthly)}${b.actual > b.monthly ? " ⚠️" : ""}`);
  if (o.balance?.amount != null) lines.push(`Kontostand: ${eur(o.balance.amount)} (${o.balance.on.split("-").reverse().join(".")})`);
  if (cash.withdrawn || cash.spent) lines.push(`Bargeld: ${eur(cash.withdrawn)} abgehoben, ${eur(cash.spent)} notiert.`);
  return lines.join("\n");
}

async function stocksText() {
  await refreshQuotes().catch(() => 0);
  const list = await listWatch();
  if (!list.length) return "Die Watchlist ist leer. Werte fügst du unter Finanzen → Aktien hinzu.";
  return [
    "Watchlist",
    ...list.map((w) => `• ${w.name ?? w.symbol}: ${w.price != null ? `${kg(w.price)} ${w.currency ?? ""}` : "–"}${w.dayPct != null ? ` (${w.dayPct > 0 ? "+" : ""}${kg(w.dayPct)} % heute)` : ""}${w.error ? " ⚠️ Kurs fehlt" : ""}`),
  ].join("\n");
}

/** „+600 Döner 30p“, „600 kcal Döner“, „Döner 600“ → Schnell-Eintrag. */
export function parseQuickMeal(s: string) {
  const t = s.trim().replace(/^\+\s*/, "");
  const protein = t.match(/(\d+(?:[.,]\d+)?)\s*(?:g\s*)?(?:p\b|protein|eiweiß)/i);
  const rest = protein ? t.replace(protein[0], " ") : t;
  const k = rest.match(/(\d{2,4})\s*(?:kcal|kal)?/i);
  if (!k) return null;
  const label = rest.replace(k[0], " ").replace(/\s+/g, " ").trim() || "Snack";
  return { kcal: +k[1], protein: protein ? num(protein[1]) : 0, label };
}

// Befehle

async function handleText(text: string): Promise<{ text: string; buttons?: Buttons } | null> {
  const m = text.match(/^\/(\w+)(?:@\w+)?\s*([\s\S]*)$/);
  const cmd = m?.[1].toLowerCase();
  const arg = (m?.[2] ?? "").trim();

  if (cmd === "start" || cmd === "hilfe" || cmd === "help") return { text: HELP() };
  if (cmd === "heute") return { text: await todayText() };
  if (cmd === "rest") return restText();
  if (cmd === "pause") {
    const h = arg ? num(arg) : undefined;
    const until = await pauseCoach("system", h && h > 0 ? h : undefined);
    return { text: `Okay, der Coach ist ruhig bis ${fmtTime(until)} Uhr. Mit /coach an wieder einschalten.` };
  }
  if (cmd === "coach") {
    if (/^an|on$/i.test(arg)) {
      await setCoach("system", { enabled: true, pausedUntil: null });
      return { text: "Coach ist wieder an." };
    }
    if (/^aus|off$/i.test(arg)) {
      await setCoach("system", { enabled: false });
      return { text: "Coach ist aus. Mit /coach an wieder einschalten." };
    }
    return restText();
  }
  if (cmd === "gewicht") {
    if (!arg) {
      const w = await nut.weightHistory(60);
      return { text: w.latest ? `Zuletzt ${kg(w.latest.kg)} kg am ${w.latest.date.split("-").reverse().join(".")}. Plan heute ${kg(w.plannedToday)} kg, Ziel ${w.plan.goalKg} kg.` : "Noch kein Gewicht eingetragen. /gewicht 72,4" };
    }
    return logWeightReply(num(arg));
  }
  if (cmd === "essen" || cmd === "kcal") {
    const q = parseQuickMeal(arg);
    if (!q) return { text: "So geht’s: /essen 600 Döner 30p (kcal, Name, optional Protein)." };
    return logQuick(q);
  }
  if (cmd === "bar") {
    const b = arg.match(/^(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur)?\s*(.*)$/i);
    if (!b) return { text: "So geht’s: /bar 12 Döner" };
    const e = await logCash("system", { amount: num(b[1]), note: b[2] || null });
    const c = await cashMonth();
    return { text: `Notiert: ${eur(e.amount)}${e.note ? ` für ${e.note}` : ""}${e.category ? ` (${e.category})` : ""}. Diesen Monat bar: ${eur(c.spent)} von ${eur(c.withdrawn)} abgehoben.` };
  }
  if (cmd === "training") return trainingMessage(arg.toLowerCase());
  if (cmd === "satz" || cmd === "saetze" || cmd === "sätze") {
    const { sets, errors } = fit.parseSets(arg);
    if (!sets.length) return { text: "So geht’s: /satz Bankdrücken 3x8 60 (Übung, Sätze×Wdh, Gewicht). Mehrere Zeilen gehen auch." };
    const today = dayKey(new Date());
    const existing = (await fit.listWorkouts(5)).find((w) => w.day === today);
    const w = existing ?? (await fit.logWorkout("system", { type: await fit.nextWorkoutType() }));
    await fit.addSets("system", w.id, sets);
    return { text: `${sets.length} Übung${sets.length === 1 ? "" : "en"} im ${fit.WORKOUT_LABEL[w.type as fit.WorkoutType]}-Training von heute eingetragen.${errors.length ? `\nNicht verstanden: ${errors.join("; ")}` : ""}` };
  }
  if (cmd === "gewohnheiten" || cmd === "habits" || cmd === "wasser") return habitsMessage();
  if (cmd === "aufgabe") {
    if (!arg) return { text: "So geht’s: /aufgabe Steuererklärung machen" };
    const t = await createTask("system", { title: arg });
    return { text: `Aufgabe angelegt: ${t.title}` };
  }
  if (cmd === "erledigt") {
    const o = await todayOverview();
    const open = [...o.overdue, ...o.dueToday];
    if (!open.length) return { text: "Heute ist nichts fällig." };
    return { text: "Was ist erledigt?", buttons: open.slice(0, 10).map((t) => [{ text: `✓ ${t.title.slice(0, 40)}`, data: `t:${t.id}` }]) };
  }
  if (cmd === "geld" || cmd === "finanzen") return { text: await moneyText() };
  if (cmd === "aktien") return { text: await stocksText() };
  if (cmd === "woche") return weeklyReview();
  if (cmd) return { text: `Den Befehl kenne ich nicht.\n\n${HELP()}` };

  // Ohne Befehl
  const weight = text.trim().match(/^(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:kg)?$/i);
  if (weight && num(weight[1]) >= 35 && num(weight[1]) <= 200) return logWeightReply(num(weight[1]));
  if (/^\+\s*\d/.test(text.trim())) {
    const q = parseQuickMeal(text);
    if (q) return logQuick(q);
  }
  if (/^bar\s+\d/i.test(text.trim())) return handleText("/" + text.trim());
  return null;
}

async function logWeightReply(value: number) {
  if (!(value >= 35 && value <= 200)) return { text: "Das sieht nicht nach einem Gewicht aus." };
  await nut.logWeight("system", { kg: value });
  const w = await nut.weightHistory(60);
  const d = w.deltaToPlan;
  return {
    text: `Eingetragen: ${kg(value)} kg.${d != null ? ` ${d >= 0 ? "Im Plan" : "Unter Plan"} (${d >= 0 ? "+" : ""}${kg(d)} kg).` : ""}${w.pace != null ? ` Tempo: ${w.pace >= 0 ? "+" : ""}${kg(w.pace)} kg/Monat.` : ""} Fortschritt zum Ziel: ${w.progressPct} %.`,
  };
}

async function logQuick(q: { kcal: number; protein: number; label: string }) {
  await nut.logMeal("system", { slot: nut.defaultSlot(), label: q.label, kcal: q.kcal, protein: q.protein });
  const d = await nut.nutritionDay();
  return { text: `Eingetragen: ${q.label} (${q.kcal} kcal${q.protein ? `, ${q.protein} g P` : ""}). Noch offen: ${fmtN(d.remaining.kcal)} kcal, ${Math.round(d.remaining.protein)} g Protein.` };
}

// Buttons

async function handleCallback(data: string): Promise<{ text: string; buttons?: Buttons; toast?: string }> {
  const [kind, a, b, c] = data.split(":");
  if (kind === "m") {
    const slot = nut.defaultSlot();
    const log = a === "r" ? await nut.logMeal("system", { slot, recipeId: +b, servings: num(c ?? "1") }) : await nut.logMeal("system", { slot, foodId: +b, grams: num(c ?? "100") });
    const d = await nut.nutritionDay();
    return { text: `✓ ${log.label} (${Math.round(log.kcal)} kcal, ${Math.round(log.protein)} g P). Noch offen: ${fmtN(d.remaining.kcal)} kcal, ${Math.round(d.remaining.protein)} g Protein.`, toast: "Eingetragen" };
  }
  if (kind === "h") {
    const h = await fit.findHabit(+a);
    if (!h) return { text: "Gewohnheit nicht gefunden." };
    await fit.logHabit("system", h.id, h.unit ? h.step : 1, { mode: h.unit ? "add" : "set" });
    const msg = await habitsMessage();
    return { ...msg, toast: `${h.name} +` };
  }
  if (kind === "t") {
    const t = await completeTask("system", +a);
    return { text: `✓ Erledigt: ${t.task?.title ?? ""}`.trim(), toast: "Erledigt" };
  }
  if (kind === "p") return { text: await confirmPending(+a, b === "y") };
  if (kind === "c" && a === "pause") {
    const until = await pauseCoach("system");
    return { text: `Okay, heute keine Essens-Hinweise mehr (bis ${fmtTime(until)} Uhr).`, toast: "Pausiert" };
  }
  if (kind === "tr") return trainingMessage(a);
  if (kind === "w" && a === "plan") {
    const monday = weekStart(addDays(dayKey(new Date()), 1));
    const week = await proposeWeek("system", monday);
    const lines = [`Wochenplan ab ${monday.split("-").reverse().join(".")}:`, ...week.days.map((d) => `• ${new Intl.DateTimeFormat("de-DE", { weekday: "short", timeZone: "UTC" }).format(new Date(d.day))}: ${d.items.map((i) => `${i.name}${i.servings !== 1 ? ` ×${kg(i.servings)}` : ""}`).join(", ")}`), "", "Anpassen kannst du ihn unter Essen → Woche."];
    return { text: lines.join("\n"), buttons: [[{ text: "Einkaufsliste daraus", data: "w:shop" }]] };
  }
  if (kind === "w" && a === "shop") {
    const monday = weekStart(addDays(dayKey(new Date()), 1));
    const list = await weekToShopping("system", monday);
    return { text: `Einkaufsliste „${list.name}“ ist angelegt. Im Dashboard unter Einkauf.` };
  }
  return { text: "Diesen Button kenne ich nicht mehr." };
}

// Telegram-Updates

type TgUser = { id: number };
type TgMessage = { message_id: number; chat: { id: number }; from?: TgUser; text?: string; caption?: string; photo?: { file_id: string; file_size?: number }[]; document?: { file_id: string; mime_type?: string } };
type TgUpdate = { update_id: number; message?: TgMessage; callback_query?: { id: string; data?: string; message?: TgMessage } };

async function downloadPhoto(fileId: string) {
  const f = await tg<{ file_path: string }>("getFile", { file_id: fileId });
  const res = await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${f.file_path}`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Foto-Download: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const mime = /\.png$/i.test(f.file_path) ? "image/png" : /\.webp$/i.test(f.file_path) ? "image/webp" : "image/jpeg";
  return { data: buf.toString("base64"), mime };
}

async function reply(r: { text: string; buttons?: Buttons }) {
  await sendChat(r.text, r.buttons);
}

async function askAgent(text: string, image?: { data: string; mime: string }) {
  const chatId = await getChatId();
  await tg("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
  const res = await runAgent(text, image);
  const buttons: Buttons = res.pending.map((p) => [
    { text: `Ja: ${p.summary.slice(0, 40)}`, data: `p:${p.id}:y` },
    { text: "Nein", data: `p:${p.id}:n` },
  ]);
  await reply({ text: res.text, buttons });
}

export async function handleUpdate(u: TgUpdate) {
  const chatId = await getChatId();
  const msg = u.message ?? u.callback_query?.message;
  if (!chatId || !msg || String(msg.chat.id) !== chatId) {
    if (u.callback_query) await tg("answerCallbackQuery", { callback_query_id: u.callback_query.id }).catch(() => {});
    return;
  }
  try {
    if (u.callback_query) {
      const r = await handleCallback(u.callback_query.data ?? "");
      await tg("answerCallbackQuery", { callback_query_id: u.callback_query.id, text: r.toast }).catch(() => {});
      // Nachricht mit den Buttons aktualisieren, damit nicht doppelt getippt wird
      await tg("editMessageReplyMarkup", { chat_id: chatId, message_id: msg.message_id, reply_markup: keyboard(undefined) ?? { inline_keyboard: [] } }).catch(() => {});
      await reply(r);
      return;
    }
    const photo = msg.photo?.at(-1);
    if (photo || (msg.document && /^image\//.test(msg.document.mime_type ?? ""))) {
      if (!agentProvider()) return reply({ text: "Fotos kann ich erst auswerten, wenn ein KI-Key hinterlegt ist." });
      const img = await downloadPhoto(photo?.file_id ?? msg.document!.file_id);
      return askAgent(msg.caption ?? "", img);
    }
    const text = (msg.text ?? "").trim();
    if (!text) return;
    const r = await handleText(text);
    if (r) return reply(r);
    if (agentProvider()) return askAgent(text);
    return reply({ text: `Das verstehe ich ohne KI-Key noch nicht.\n\n${HELP()}` });
  } catch (e) {
    console.error("Telegram-Update:", e);
    await sendChat(`Das hat nicht geklappt: ${(e as Error).message}`).catch(() => {});
  }
}

async function getOffset() {
  const [row] = await db.select().from(settings).where(eq(settings.key, OFFSET_KEY));
  return row ? Number(row.value) : 0;
}

async function setOffset(n: number) {
  await db.insert(settings).values({ key: OFFSET_KEY, value: String(n) }).onConflictDoUpdate({ target: settings.key, set: { value: String(n) } });
}

/** Long-Polling-Schleife. Endet erst, wenn `signal` abbricht. */
export async function pollTelegram(signal: AbortSignal) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return;
  await tg("deleteWebhook", {}).catch(() => {});
  await tg("setMyCommands", { commands: COMMANDS }).catch((e) => console.error("setMyCommands:", e));
  let offset = await getOffset();
  while (!signal.aborted) {
    try {
      const updates = await tg<TgUpdate[]>("getUpdates", { offset, timeout: 50, allowed_updates: ["message", "callback_query"] });
      for (const u of updates) {
        offset = u.update_id + 1;
        await setOffset(offset);
        await handleUpdate(u);
      }
    } catch (e) {
      if (signal.aborted) break;
      console.error("Telegram-Polling:", (e as Error).message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

export { handleText as _handleText, handleCallback as _handleCallback };
