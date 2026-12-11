import { revokeToken } from "@/lib/tokens";

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const token = form?.get("token");
  if (typeof token === "string") await revokeToken(token);
  return new Response(null, { status: 200 });
}
