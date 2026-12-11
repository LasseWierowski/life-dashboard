import { eq } from "drizzle-orm";
import { db } from "@/db";
import { oauthClients } from "@/db/schema";
import { MCP_RESOURCE, PUBLIC_URL } from "./tokens";

export const authServerMetadata = () => ({
  issuer: PUBLIC_URL,
  authorization_endpoint: `${PUBLIC_URL}/oauth/authorize`,
  token_endpoint: `${PUBLIC_URL}/oauth/token`,
  registration_endpoint: `${PUBLIC_URL}/oauth/register`,
  revocation_endpoint: `${PUBLIC_URL}/oauth/revoke`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  revocation_endpoint_auth_methods_supported: ["none"],
  scopes_supported: ["mcp"],
  authorization_response_iss_parameter_supported: true,
  client_id_metadata_document_supported: true,
});

export const resourceMetadata = () => ({
  resource: MCP_RESOURCE,
  authorization_servers: [PUBLIC_URL],
  bearer_methods_supported: ["header"],
  scopes_supported: ["mcp"],
  resource_name: "Life Dashboard",
});

export function validRedirectUri(uri: string) {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

/** Akzeptiert die eigene Ressource (mit oder ohne /mcp) – sonst falsche Audience. */
export const validResource = (r: string | null | undefined) => !r || [MCP_RESOURCE, PUBLIC_URL].includes(r.replace(/\/$/, ""));

export type Client = { clientId: string; clientName: string | null; redirectUris: string[] };

/** Registrierter Client (DCR) oder Client-ID-Metadata-Document (client_id ist eine https-URL). */
export async function getClient(clientId: string): Promise<Client | null> {
  const [row] = await db.select().from(oauthClients).where(eq(oauthClients.clientId, clientId));
  if (row) return row;
  if (!clientId.startsWith("https://")) return null;
  try {
    const res = await fetch(clientId, { signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!res.ok) return null;
    const doc = await res.json();
    if (doc.client_id !== clientId || !Array.isArray(doc.redirect_uris)) return null;
    return { clientId, clientName: doc.client_name ?? new URL(clientId).host, redirectUris: doc.redirect_uris.filter(validRedirectUri) };
  } catch {
    return null;
  }
}

export const oauthError = (error: string, description: string, status = 400) =>
  Response.json({ error, error_description: description }, { status, headers: { "Cache-Control": "no-store" } });
