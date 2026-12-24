import { isConfigured, redirectTo, supabaseServer } from "../../../lib/auth";

export async function POST() {
  if (isConfigured()) await (await supabaseServer()).auth.signOut({ scope: "local" });
  return redirectTo("/login");
}
