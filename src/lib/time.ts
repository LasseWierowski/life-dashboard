export const TZ = "Europe/Berlin";

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
  weekday: "short",
});

export function berlinParts(d: Date): Parts & { weekday: number } {
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    year: +p.year,
    month: +p.month,
    day: +p.day,
    hour: +p.hour,
    minute: +p.minute,
    second: +p.second,
    weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday),
  };
}

/** Lokale Berliner Wandzeit → Date (UTC). Monat 1-basiert, Überlauf erlaubt (z. B. day 32). */
export function fromBerlin(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const offset = (t: number) => {
    const p = berlinParts(new Date(t));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t);
}

/**
 * Akzeptiert ISO mit Offset ("2026-12-11T09:00:00Z"), lokal ohne Offset ("2026-12-11T09:00",
 * gilt als Berliner Zeit) oder nur Datum ("2026-12-11", Mitternacht Berlin).
 */
export function parseDateInput(s: string): Date {
  const v = s.trim();
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(v)) {
    const d = new Date(v);
    if (isNaN(+d)) throw new Error(`Ungültiges Datum: ${s}`);
    return d;
  }
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) throw new Error(`Ungültiges Datum: ${s}`);
  return fromBerlin(+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
}

export const optionalDate = (s: FormDataEntryValue | string | null | undefined) => {
  const v = typeof s === "string" ? s.trim() : "";
  return v ? parseDateInput(v) : null;
};

/** Start und Ende (exklusiv) des Berliner Tages, in dem `d` liegt, plus `offsetDays`. */
export function berlinDay(d = new Date(), offsetDays = 0) {
  const p = berlinParts(d);
  return {
    start: fromBerlin(p.year, p.month, p.day + offsetDays),
    end: fromBerlin(p.year, p.month, p.day + offsetDays + 1),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Wert für <input type="datetime-local"> in Berliner Zeit. */
export function toLocalInput(d: Date | null | undefined) {
  if (!d) return "";
  const p = berlinParts(d);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** ISO mit Berliner Offset, für MCP-Ausgaben. */
export function toBerlinIso(d: Date | null | undefined) {
  if (!d) return null;
  const p = berlinParts(d);
  const off = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - +d) / 60000);
  const sign = off >= 0 ? "+" : "-";
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}${sign}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}

export const fmtTime = (d: Date) => new Intl.DateTimeFormat("de-DE", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
export const fmtDay = (d: Date) => new Intl.DateTimeFormat("de-DE", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(d);
export const fmtShort = (d: Date) =>
  new Intl.DateTimeFormat("de-DE", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
export const dayKey = (d: Date) => {
  const p = berlinParts(d);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
};

export const RECURRENCE = ["daily", "weekdays", "weekly", "monthly", "yearly"] as const;
export type Recurrence = (typeof RECURRENCE)[number];
export const RECURRENCE_LABEL: Record<Recurrence, string> = {
  daily: "täglich",
  weekdays: "werktags",
  weekly: "wöchentlich",
  monthly: "monatlich",
  yearly: "jährlich",
};

export function nextOccurrence(d: Date, rule: Recurrence): Date {
  const p = berlinParts(d);
  const at = (y: number, m: number, day: number) => fromBerlin(y, m, day, p.hour, p.minute);
  switch (rule) {
    case "daily":
      return at(p.year, p.month, p.day + 1);
    case "weekdays": {
      const add = p.weekday === 5 ? 3 : p.weekday === 6 ? 2 : 1;
      return at(p.year, p.month, p.day + add);
    }
    case "weekly":
      return at(p.year, p.month, p.day + 7);
    case "monthly":
      return at(p.year, p.month + 1, p.day);
    case "yearly":
      return at(p.year + 1, p.month, p.day);
  }
}
