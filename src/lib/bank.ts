// Bankanbindung über Enable Banking (PSD2, „restricted mode“ für eigene Konten, kostenlos).
// Konfiguration: ENABLE_BANKING_APP_ID + privater Schlüssel (PEM) in ENABLE_BANKING_KEY_FILE
// (Standard /app/uploads/.secrets/enablebanking.pem). Einrichtung: ops/bank-setup.sh.
import { createSign, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { importTransactions, lastImport, type TxInput } from "./finance";
import { type Actor, audit } from "./services";

const API = "https://api.enablebanking.com";
const SESSION_KEY = "bank_session";
const STATE_KEY = "bank_auth_state";
const KEY_FILE = process.env.ENABLE_BANKING_KEY_FILE ?? "/app/uploads/.secrets/enablebanking.pem";

export type BankSession = {
  sessionId: string;
  aspsp: string;
  validUntil: string;
  accounts: { uid: string; iban: string | null; name: string | null }[];
  lastSync?: string;
  lastError?: string | null;
};

async function getSetting(key: string) {
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return row?.value ?? null;
}
async function setSetting(key: string, value: string | null) {
  if (value === null) await db.delete(settings).where(eq(settings.key, key));
  else await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

async function privateKey() {
  try {
    return await readFile(KEY_FILE, "utf8");
  } catch {
    return null;
  }
}

export async function bankConfigured() {
  return Boolean(process.env.ENABLE_BANKING_APP_ID && (await privateKey()));
}

export async function bankSession(): Promise<BankSession | null> {
  const v = await getSetting(SESSION_KEY);
  return v ? (JSON.parse(v) as BankSession) : null;
}

const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");

async function jwt() {
  const appId = process.env.ENABLE_BANKING_APP_ID;
  const key = await privateKey();
  if (!appId || !key) throw new Error("Bankanbindung ist noch nicht eingerichtet");
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ typ: "JWT", alg: "RS256", kid: appId })}.${b64({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp: now + 3600 })}`;
  const sig = createSign("RSA-SHA256").update(body).sign(key).toString("base64url");
  return `${body}.${sig}`;
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    headers: { authorization: `Bearer ${await jwt()}`, "content-type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Enable Banking ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

type Aspsp = { name: string; country: string; bic?: string; maximum_consent_validity?: number };

/** Banken in Deutschland, optional nach Namen gefiltert. */
export async function listBanks(q = "") {
  const { aspsps } = await api<{ aspsps: Aspsp[] }>("/aspsps?country=DE&psu_type=personal");
  const needle = q.trim().toLowerCase();
  return aspsps.filter((a) => !needle || a.name.toLowerCase().includes(needle)).slice(0, 40);
}

/** Startet die Freigabe bei der Bank und liefert die URL, auf die der Browser weiterleitet. */
export async function startAuth(aspspName: string) {
  const banks = await listBanks(aspspName);
  const bank = banks.find((b) => b.name === aspspName);
  if (!bank) throw new Error("Bank nicht gefunden");
  const maxSec = bank.maximum_consent_validity ?? 90 * 86400;
  const validUntil = new Date(Date.now() + Math.min(maxSec, 180 * 86400) * 1000 - 60_000).toISOString();
  const state = randomBytes(16).toString("hex");
  await setSetting(STATE_KEY, JSON.stringify({ state, aspsp: bank.name }));
  const { url } = await api<{ url: string }>("/auth", {
    method: "POST",
    body: JSON.stringify({
      access: { valid_until: validUntil },
      aspsp: { name: bank.name, country: "DE" },
      state,
      redirect_url: `${process.env.PUBLIC_URL}/finanzen/bank/callback`,
      psu_type: "personal",
      language: "de",
    }),
  });
  return url;
}

type SessionRes = { session_id: string; access: { valid_until: string }; accounts: { uid: string; account_id?: { iban?: string }; name?: string }[] };

export async function finishAuth(actor: Actor, code: string, state: string) {
  const saved = JSON.parse((await getSetting(STATE_KEY)) ?? "null") as { state: string; aspsp: string } | null;
  if (!saved || saved.state !== state) throw new Error("Ungültige oder abgelaufene Anfrage, bitte neu verbinden");
  const s = await api<SessionRes>("/sessions", { method: "POST", body: JSON.stringify({ code }) });
  const session: BankSession = {
    sessionId: s.session_id,
    aspsp: saved.aspsp,
    validUntil: s.access.valid_until,
    accounts: s.accounts.map((a) => ({ uid: a.uid, iban: a.account_id?.iban ?? null, name: a.name ?? null })),
  };
  await setSetting(SESSION_KEY, JSON.stringify(session));
  await setSetting(STATE_KEY, null);
  await audit(actor, "connect", "bank", null, { aspsp: session.aspsp, accounts: session.accounts.length, validUntil: session.validUntil });
  return session;
}

export async function disconnect(actor: Actor) {
  const s = await bankSession();
  if (s) {
    await api(`/sessions/${s.sessionId}`, { method: "DELETE" }).catch(() => null);
    await setSetting(SESSION_KEY, null);
    await audit(actor, "disconnect", "bank", null, { aspsp: s.aspsp });
  }
}

type EbTx = {
  transaction_amount: { amount: string; currency: string };
  credit_debit_indicator: "CRDT" | "DBIT";
  status?: string;
  booking_date?: string;
  value_date?: string;
  transaction_date?: string;
  creditor?: { name?: string } | null;
  debtor?: { name?: string } | null;
  remittance_information?: string[] | null;
  bank_transaction_code?: { description?: string } | null;
  balance_after_transaction?: { amount: string } | null;
};

const toRow = (t: EbTx, iban: string | null): TxInput | null => {
  const bookedOn = t.booking_date ?? t.value_date ?? t.transaction_date;
  if (!bookedOn || (t.status && t.status !== "BOOK")) return null;
  const amt = Number(t.transaction_amount.amount);
  const amount = t.credit_debit_indicator === "DBIT" ? -Math.abs(amt) : Math.abs(amt);
  const party = (t.credit_debit_indicator === "DBIT" ? t.creditor?.name : t.debtor?.name) ?? null;
  return {
    bookedOn,
    amount,
    counterparty: party,
    purpose: (t.remittance_information ?? []).join(" ") || null,
    bookingText: t.bank_transaction_code?.description ?? null,
    balance: t.balance_after_transaction ? Number(t.balance_after_transaction.amount) : null,
    account: iban,
  };
};

/**
 * Neue Umsätze holen. Beim ersten Mal ab dem Tag nach dem letzten CSV-Import (sonst 90 Tage),
 * danach überlappend ab 5 Tage vor dem letzten Abruf; Doppelte fängt der Fingerabdruck ab.
 */
export async function syncBank(actor: Actor) {
  const s = await bankSession();
  if (!s) throw new Error("Keine Bank verbunden");
  if (new Date(s.validUntil) < new Date()) throw new Error("Die Bankfreigabe ist abgelaufen, bitte neu verbinden");
  const last = await lastImport();
  const since = s.lastSync
    ? new Date(new Date(s.lastSync).getTime() - 5 * 86400_000).toISOString().slice(0, 10)
    : last?.max
      ? new Date(new Date(last.max).getTime() + 86400_000).toISOString().slice(0, 10)
      : new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10);
  let total = { rows: 0, inserted: 0, skipped: 0 };
  try {
    for (const acc of s.accounts) {
      const rows: TxInput[] = [];
      let cont: string | undefined;
      for (let page = 0; page < 50; page++) {
        const q = new URLSearchParams({ date_from: since, ...(cont && { continuation_key: cont }) });
        const res = await api<{ transactions: EbTx[]; continuation_key?: string | null }>(`/accounts/${acc.uid}/transactions?${q}`);
        for (const t of res.transactions) {
          const r = toRow(t, acc.iban);
          if (r) rows.push(r);
        }
        if (!res.continuation_key) break;
        cont = res.continuation_key;
      }
      const r = await importTransactions(actor, rows, "bank");
      total = { rows: total.rows + r.rows, inserted: total.inserted + r.inserted, skipped: total.skipped + r.skipped };
    }
    await setSetting(SESSION_KEY, JSON.stringify({ ...s, lastSync: new Date().toISOString(), lastError: null }));
  } catch (e) {
    await setSetting(SESSION_KEY, JSON.stringify({ ...s, lastError: (e as Error).message.slice(0, 300) }));
    throw e;
  }
  return { ...total, since };
}
