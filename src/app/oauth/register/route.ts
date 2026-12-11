import { count } from "drizzle-orm";
import { db } from "@/db";
import { oauthClients } from "@/db/schema";
import { oauthError, validRedirectUri } from "@/lib/oauth";
import { randomToken } from "@/lib/tokens";

const MAX_CLIENTS = 50;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const uris = body?.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10 || !uris.every((u) => typeof u === "string" && validRedirectUri(u))) {
    return oauthError("invalid_redirect_uri", "redirect_uris müssen https (oder http://localhost) sein");
  }
  const [{ n }] = await db.select({ n: count() }).from(oauthClients);
  if (n >= MAX_CLIENTS) return oauthError("invalid_client_metadata", "Zu viele registrierte Clients", 403);

  const clientName = typeof body.client_name === "string" ? body.client_name.slice(0, 100) : null;
  const clientId = randomToken("ldc_");
  await db.insert(oauthClients).values({ clientId, clientName, redirectUris: uris });
  return Response.json(
    {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: clientName ?? undefined,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: "mcp",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
