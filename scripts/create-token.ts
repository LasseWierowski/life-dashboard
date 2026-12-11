// Erzeugt ein statisches MCP-Bearer-Token (für Claude Code/Desktop). Ausgabe nur das Token → direkt in eine Datei umleiten.
// Widerrufen: create-token --revoke <name>
import { and, eq } from "drizzle-orm";
import { db } from "../src/db";
import { apiTokens, users } from "../src/db/schema";
import { issueToken } from "../src/lib/tokens";

const name = process.argv[2] === "--revoke" ? process.argv[3] : process.argv[2];
if (!name) {
  console.error("Aufruf: create-token <name> | create-token --revoke <name>");
  process.exit(1);
}
if (process.argv[2] === "--revoke") {
  const rows = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.kind, "static"), eq(apiTokens.name, name)))
    .returning();
  console.error(`${rows.length} Token widerrufen.`);
} else {
  const [user] = await db.select().from(users).limit(1);
  if (!user) throw new Error("Kein Nutzer vorhanden");
  process.stdout.write((await issueToken("static", user.id, { name, scope: "mcp" })) + "\n");
}
process.exit(0);
