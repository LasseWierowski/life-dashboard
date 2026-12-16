"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, count, eq, gt, lt, or } from "drizzle-orm";
import { verify as verifyPassword } from "@node-rs/argon2";
import { verify as verifyTotp } from "otplib";
import { db } from "@/db";
import { loginAttempts, sessions, users } from "@/db/schema";
import { createSession, destroySession, safeNext } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
// Argon2id-Hash eines Zufallswerts, damit unbekannte Nutzer gleich lange brauchen
const DUMMY_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$uUM7N7WUr1SFSvFo7HCcig$uKDv6Ol8B2tLwewzg4QpQ62zgjS/6Ej0n6r4Kk0tAew";

export type LoginState = { error?: string };

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  const ip = (await headers()).get("x-real-ip") ?? "unknown";

  const since = new Date(Date.now() - WINDOW_MS);
  const [{ failures }] = await db
    .select({ failures: count() })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.success, false),
        gt(loginAttempts.createdAt, since),
        or(eq(loginAttempts.ip, ip), eq(loginAttempts.username, username)),
      ),
    );
  if (failures >= MAX_FAILURES) {
    return { error: "Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen." };
  }

  const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);
  const passwordOk = await verifyPassword(user?.passwordHash ?? DUMMY_HASH, password).catch(() => false);
  const codeOk =
    !!user &&
    /^\d{6}$/.test(code) &&
    (await verifyTotp({ secret: user.totpSecret, token: code, epochTolerance: 30 })).valid;
  const success = !!user && passwordOk && codeOk;

  await db.insert(loginAttempts).values({ ip, username: username.slice(0, 100), success });
  if (!success) return { error: "Anmeldung fehlgeschlagen. Bitte Eingaben prüfen." };

  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db.delete(loginAttempts).where(lt(loginAttempts.createdAt, new Date(Date.now() - 30 * 24 * 3600 * 1000)));
  await createSession(user.id);
  const next = formData.get("next");
  redirect(next ? safeNext(next) : safeNext((await getSettings()).startPage));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
