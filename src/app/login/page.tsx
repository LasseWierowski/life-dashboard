import { redirect } from "next/navigation";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getCurrentUser()) redirect(next);
  return (
    <div className="login-wrap">
      <div className="card login-card">
        <h1 className="page-title">Anmelden</h1>
        <p className="page-sub">Life Dashboard</p>
        <LoginForm next={next} />
      </div>
    </div>
  );
}
