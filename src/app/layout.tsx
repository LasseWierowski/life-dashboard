import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { getSettings } from "@/lib/settings";
import "./globals.css";

export const metadata: Metadata = {
  title: "Life Dashboard",
  appleWebApp: { capable: true, title: "Life", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121214" },
  ],
};

// Das Thema steht im HTML, damit beim Laden nichts umspringt. Ohne Datenbank bleibt es beim System.
async function theme() {
  try {
    return (await getSettings()).theme;
  } catch {
    return "system" as const;
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const t = await theme();
  return (
    <html lang="de" data-theme={t === "system" ? undefined : t} className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
