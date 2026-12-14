import { getCurrentUser } from "@/lib/auth";
import { finishAuth, syncBank } from "@/lib/bank";

// Relative Weiterleitung: hinter Caddy kennt req.url nur den internen Host.
const seeOther = (location: string) => new Response(null, { status: 303, headers: { location } });

/** Rückkehr von der Bank nach der Freigabe (Enable Banking leitet mit ?code&state hierher). */
export async function GET(req: Request) {
  if (!(await getCurrentUser())) return seeOther("/login");
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? "";
  const error = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (!code) return seeOther(`/finanzen?tab=bank&fehler=${encodeURIComponent(error ?? "Freigabe abgebrochen")}`);
  try {
    await finishAuth("ui", code, state);
    const r = await syncBank("ui");
    return seeOther(`/finanzen?tab=bank&ok=${encodeURIComponent(`Bank verbunden, ${r.inserted} Umsätze abgerufen`)}`);
  } catch (e) {
    return seeOther(`/finanzen?tab=bank&fehler=${encodeURIComponent((e as Error).message)}`);
  }
}
