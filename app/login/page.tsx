import { redirect } from "next/navigation";
import { isLoggedIn, missingSettings } from "../../lib/auth";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  credenciais: "E-mail ou senha incorretos.",
  limite: "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
  servico: "O serviço de login não respondeu. Tente novamente.",
};

export default async function Login({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  if (await isLoggedIn()) redirect("/");
  const { erro } = await searchParams;
  const missing = missingSettings();
  const message = missing.length
    ? `Login não configurado. Falta preencher: ${missing.join(", ")}.`
    : erro ? ERRORS[erro] || ERRORS.servico : "";

  return (
    <main className="login">
      <form className="panel" action="/auth/login" method="post">
        <div className="brand">MY<span>MUSIC</span></div>
        <h2>Entrar</h2>
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" autoComplete="username" required autoFocus/>
        <label htmlFor="password">Senha</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required/>
        {message && <p className="error" role="alert">{message}</p>}
        <button className="primary">Entrar</button>
      </form>
    </main>
  );
}
