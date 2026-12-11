import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <div className="login-wrap">
      <div className="card login-card">
        <h1 className="page-title">Anmelden</h1>
        <p className="page-sub">Life Dashboard</p>
        <LoginForm />
      </div>
    </div>
  );
}
