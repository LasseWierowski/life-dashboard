import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getClient, validResource } from "@/lib/oauth";
import { decide } from "./actions";

type Params = Record<string, string | string[] | undefined>;

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Params> }) {
  const raw = await searchParams;
  const q = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");

  if (!(await getCurrentUser())) {
    const qs = new URLSearchParams(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string"));
    redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${qs}`)}`);
  }

  const client = await getClient(q("client_id"));
  let problem = "";
  if (!client) problem = "Unbekannter Client.";
  else if (!client.redirectUris.includes(q("redirect_uri"))) problem = "Redirect-URI ist für diesen Client nicht registriert.";
  else if (q("response_type") !== "code") problem = "Nur response_type=code wird unterstützt.";
  else if (!q("code_challenge") || q("code_challenge_method") !== "S256") problem = "PKCE (S256) ist erforderlich.";
  else if (!validResource(q("resource") || null)) problem = "Unbekannte Ressource.";

  return (
    <div className="login-wrap">
      <div className="card login-card">
        <h1 className="page-title">Zugriff erlauben?</h1>
        {problem ? (
          <p className="error">{problem}</p>
        ) : (
          <>
            <p className="page-sub">
              <strong>{client!.clientName ?? "Ein Client"}</strong> möchte über MCP auf dein Life Dashboard zugreifen (Aufgaben, Termine,
              Ziele lesen und ändern). Weiterleitung an {new URL(q("redirect_uri")).host}.
            </p>
            <form action={decide}>
              {["client_id", "redirect_uri", "state", "code_challenge", "resource"].map((k) => (
                <input key={k} type="hidden" name={k} value={q(k)} />
              ))}
              <button className="button" type="submit" name="decision" value="approve">
                Erlauben
              </button>
              <button className="button-ghost" type="submit" name="decision" value="deny" style={{ width: "100%", marginTop: 8 }}>
                Ablehnen
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
