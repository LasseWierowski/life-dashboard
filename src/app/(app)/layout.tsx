import { CommandPalette } from "@/components/command-palette";
import { Nav } from "@/components/nav";
import { Topbar } from "@/components/topbar";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <div className="shell">
      <Nav />
      <div className="content">
        <Topbar />
        <main className="main">{children}</main>
      </div>
      <CommandPalette />
    </div>
  );
}
