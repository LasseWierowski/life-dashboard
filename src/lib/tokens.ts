import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens } from "@/db/schema";

export const PUBLIC_URL = (process.env.PUBLIC_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const MCP_RESOURCE = `${PUBLIC_URL}/mcp`;
export const ACCESS_TTL_S = 60 * 60;
export const REFRESH_TTL_S = 60 * 24 * 3600;

export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
export const randomToken = (prefix = "") => prefix + randomBytes(32).toString("base64url");

export async function issueToken(kind: "access" | "refresh" | "static", userId: number, opts: { clientId?: string; name?: string; scope?: string; ttlS?: number } = {}) {
  const token = randomToken(kind === "static" ? "ldm_" : kind === "access" ? "lda_" : "ldr_");
  await db.insert(apiTokens).values({
    tokenHash: sha256(token),
    kind,
    userId,
    clientId: opts.clientId,
    name: opts.name,
    scope: opts.scope,
    expiresAt: opts.ttlS ? new Date(Date.now() + opts.ttlS * 1000) : null,
  });
  return token;
}

export async function findToken(token: string, kinds: string[]) {
  const [row] = await db
    .select()
    .from(apiTokens)
    .where(
      and(
        eq(apiTokens.tokenHash, sha256(token)),
        inArray(apiTokens.kind, kinds),
        isNull(apiTokens.revokedAt),
        or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, new Date())),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function verifyBearer(req: Request) {
  const m = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
  if (!m) return null;
  const row = await findToken(m[1], ["access", "static"]);
  if (row) await db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.tokenHash, row.tokenHash));
  return row;
}

export const revokeToken = (token: string) =>
  db.update(apiTokens).set({ revokedAt: new Date() }).where(eq(apiTokens.tokenHash, sha256(token)));
