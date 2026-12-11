import { createHash } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens, oauthCodes } from "@/db/schema";
import { oauthError, validResource } from "@/lib/oauth";
import { ACCESS_TTL_S, findToken, issueToken, REFRESH_TTL_S, sha256 } from "@/lib/tokens";

async function tokenResponse(userId: number, clientId: string, scope: string) {
  const access = await issueToken("access", userId, { clientId, scope, ttlS: ACCESS_TTL_S });
  const refresh = await issueToken("refresh", userId, { clientId, scope, ttlS: REFRESH_TTL_S });
  return Response.json(
    { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope },
    { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } },
  );
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return oauthError("invalid_request", "Formular erwartet");
  const p = (k: string) => (form.get(k) as string | null) ?? undefined;
  const clientId = p("client_id");
  if (!clientId) return oauthError("invalid_client", "client_id fehlt", 401);
  if (!validResource(p("resource"))) return oauthError("invalid_target", "Unbekannte Ressource");

  if (p("grant_type") === "authorization_code") {
    const code = p("code");
    const verifier = p("code_verifier");
    if (!code || !verifier) return oauthError("invalid_request", "code und code_verifier erforderlich");
    const [row] = await db
      .update(oauthCodes)
      .set({ usedAt: new Date() })
      .where(and(eq(oauthCodes.codeHash, sha256(code)), isNull(oauthCodes.usedAt), gt(oauthCodes.expiresAt, new Date())))
      .returning();
    if (!row || row.clientId !== clientId || row.redirectUri !== p("redirect_uri")) {
      return oauthError("invalid_grant", "Code ungültig oder abgelaufen");
    }
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    if (challenge !== row.codeChallenge) return oauthError("invalid_grant", "PKCE-Prüfung fehlgeschlagen");
    return tokenResponse(row.userId, clientId, row.scope ?? "mcp");
  }

  if (p("grant_type") === "refresh_token") {
    const token = p("refresh_token");
    const row = token ? await findToken(token, ["refresh"]) : null;
    if (!row || row.clientId !== clientId) return oauthError("invalid_grant", "Refresh-Token ungültig");
    await db.update(apiTokens).set({ revokedAt: new Date() }).where(eq(apiTokens.tokenHash, row.tokenHash));
    return tokenResponse(row.userId, clientId, row.scope ?? "mcp");
  }

  return oauthError("unsupported_grant_type", "Nur authorization_code und refresh_token");
}
