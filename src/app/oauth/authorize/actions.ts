"use server";

import { redirect } from "next/navigation";
import { db } from "@/db";
import { oauthCodes } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getClient, validResource } from "@/lib/oauth";
import { PUBLIC_URL, randomToken, sha256 } from "@/lib/tokens";

export async function decide(formData: FormData) {
  const user = await requireUser();
  const f = (k: string) => String(formData.get(k) ?? "");
  const client = await getClient(f("client_id"));
  const redirectUri = f("redirect_uri");
  if (!client || !client.redirectUris.includes(redirectUri) || !validResource(f("resource") || null)) {
    throw new Error("Ungültige Autorisierungsanfrage");
  }
  const target = new URL(redirectUri);
  if (f("state")) target.searchParams.set("state", f("state"));
  target.searchParams.set("iss", PUBLIC_URL);

  if (f("decision") !== "approve") {
    target.searchParams.set("error", "access_denied");
    redirect(target.toString());
  }

  const code = randomToken();
  await db.insert(oauthCodes).values({
    codeHash: sha256(code),
    clientId: client.clientId,
    userId: user.id,
    redirectUri,
    codeChallenge: f("code_challenge"),
    resource: f("resource") || null,
    scope: "mcp",
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });
  target.searchParams.set("code", code);
  redirect(target.toString());
}
