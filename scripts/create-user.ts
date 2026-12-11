// Legt einen Nutzer an (oder setzt mit --reset Passwort + TOTP neu).
// Gibt Zugangsdaten als JSON auf stdout aus – Ausgabe direkt in eine Datei umleiten.
import { randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { generateSecret, generateURI } from "otplib";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { users } from "../src/db/schema";

const username = (process.argv[2] ?? "").trim().toLowerCase();
const reset = process.argv.includes("--reset");
if (!username) {
  console.error("Aufruf: create-user <username> [--reset]");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const db = drizzle(sql);

const password = randomBytes(24).toString("base64url");
const totpSecret = generateSecret();
const passwordHash = await hash(password);

const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.username, username));
if (existing && !reset) {
  console.error(`Nutzer "${username}" existiert bereits. Mit --reset neu setzen.`);
  await sql.end();
  process.exit(1);
}
if (existing) {
  await db.update(users).set({ passwordHash, totpSecret }).where(eq(users.id, existing.id));
} else {
  await db.insert(users).values({ username, passwordHash, totpSecret });
}
await sql.end();

const otpauthUri = generateURI({ issuer: "Life Dashboard", label: username, secret: totpSecret });
process.stdout.write(JSON.stringify({ username, password, totpSecret, otpauthUri }) + "\n");
