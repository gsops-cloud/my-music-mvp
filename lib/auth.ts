import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Nomes (nunca valores) das variáveis de login ausentes ou vazias. */
export function missingSettings() {
  return ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"].filter(name => !process.env[name]?.trim());
}

export function isConfigured() {
  return missingSettings().length === 0;
}

/** Quem entra é decidido só no Supabase: vale qualquer usuário cadastrado lá com e-mail e senha. */
export async function hasUser(supabase: ReturnType<typeof supabaseWith>) {
  const { data } = await supabase.auth.getClaims();
  return Boolean(data?.claims?.email);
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
  return hasUser(await supabaseServer());
}

// Location relativo: funciona igual no Docker e na Vercel.
export function redirectTo(path: string) {
  return new Response(null, { status: 303, headers: { Location: path } });
}
