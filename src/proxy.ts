import { NextResponse, type NextRequest } from "next/server";

// Grobe Vorprüfung (Cookie vorhanden). Die echte Prüfung gegen die DB passiert im (app)-Layout.
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("ld_session");
  const isLogin = request.nextUrl.pathname === "/login";
  if (!hasSession && !isLogin) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icons/|icon.svg|apple-icon.png|manifest.webmanifest|favicon.ico).*)"],
};
