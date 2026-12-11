import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { globalSearch } from "@/lib/search";

export async function GET(req: Request) {
  if (!(await getCurrentUser())) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
  return NextResponse.json({ hits: await globalSearch(new URL(req.url).searchParams.get("q") ?? "") });
}
