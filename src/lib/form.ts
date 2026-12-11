export const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export const optStr = (f: FormData, k: string) => str(f, k) || null;
/** Zahl aus einem Formularfeld, akzeptiert auch Komma als Dezimaltrenner. */
export const num = (f: FormData, k: string) => {
  const v = str(f, k).replace(",", ".");
  return v && !isNaN(Number(v)) ? Number(v) : null;
};
export const int = (f: FormData, k: string) => {
  const v = num(f, k);
  return v == null ? null : Math.trunc(v);
};
