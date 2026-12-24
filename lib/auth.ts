import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Nomes (nunca valores) das variáveis de login ausentes ou vazias. */
export function missingSettings() {
  return ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "ALLOWED_EMAILS"].filter(name => !process.env[name]?.trim());
}

export function isConfigured() {
  return missingSettings().length === 0;
}

// Segunda barreira: mesmo que alguém consiga criar uma conta no Supabase,
// só entra quem está em ALLOWED_EMAILS. Lista vazia bloqueia todo mundo.
export function isAllowed(email: unknown) {
  if (typeof email !== "string" || !email) return false;
  const allowed = (process.env.ALLOWED_EMAILS || "").split(",").map(item => item.trim().toLowerCase());
  return allowed.includes(email.toLowerCase());
}

export function supabaseWith(cookieMethods: CookieMethodsServer) {
  return createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookies: cookieMethods,
    // Todo o login acontece no servidor, então o JavaScript da página não precisa ler a sessão.
    cookieOptions: { httpOnly: true, sameSite: "lax", secure: Boolean(process.env.VERCEL) },
  });
}

export async function supabaseServer() {
  const store = await cookies();
  return supabaseWith({
    getAll: () => store.getAll(),
    setAll: items => {
      try { items.forEach(({ name, value, options }) => store.set(name, value, options)); }
      catch { /* Páginas não podem gravar cookies; o middleware já renovou a sessão. */ }
    },
  });
}

/** Confere a sessão. Usado em cada página e rota, sem depender só do middleware. */
export async function isLoggedIn() {
  if (!isConfigured()) return false;
  const { data } = await (await supabaseServer()).auth.getClaims();
  return isAllowed(data?.claims?.email);
}

// Location relativo: funciona igual no Docker e na Vercel.
export function redirectTo(path: string) {
  return new Response(null, { status: 303, headers: { Location: path } });
}
