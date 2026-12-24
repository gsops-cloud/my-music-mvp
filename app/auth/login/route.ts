import { isAllowed, isConfigured, redirectTo, supabaseServer } from "../../../lib/auth";

export async function POST(request: Request) {
  if (!isConfigured()) return redirectTo("/login");
  const form = await request.formData();
  const email = String(form.get("email") || "").trim();
  const password = String(form.get("password") || "");
  if (!email || !password || !isAllowed(email)) return redirectTo("/login?erro=credenciais");

  const { error } = await (await supabaseServer()).auth.signInWithPassword({ email, password });
  if (!error) return redirectTo("/");
  if (error.status === 429) return redirectTo("/login?erro=limite");
  if (error.code === "invalid_credentials" || error.code === "email_not_confirmed") return redirectTo("/login?erro=credenciais");
  console.error("Falha no login:", error.status, error.code);
  return redirectTo("/login?erro=servico");
}
