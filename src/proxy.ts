import { NextResponse, type NextRequest } from "next/server";

// Grobe Vorprüfung (Cookie vorhanden). Die echte Prüfung gegen die DB passiert im (app)-Layout
// bzw. auf der Autorisierungsseite. /mcp und die OAuth-Endpunkte prüfen Bearer-Tokens selbst.
// Uploads sind ausgenommen (kein 10-MB-Puffer im Proxy): /api/files/upload prüft die Session,
// /upload/<token> und /api/upload/<token> den Einmal-Link.
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/login" || request.cookies.has("ld_session")) return NextResponse.next();
  const url = new URL("/login", request.url);
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|icons/|icon.svg|apple-icon.png|manifest.webmanifest|favicon.ico|mcp|\\.well-known/|oauth/register|oauth/token|oauth/revoke|upload/|api/upload/|api/files/upload).*)",
  ],
};
