import { hasUser, isConfigured, supabaseServer } from "./auth";

export type Playlist = { id: string; name: string; tracks: string[] };
type Client = Awaited<ReturnType<typeof supabaseServer>>;
type DbError = { code?: string; message: string };

const PAGE = 1000; // Máximo de linhas que o Supabase devolve por consulta.
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const fail = (detail: string, status: number) => Response.json({ detail }, { status });
export const badRequest = (detail: string) => fail(detail, 400);
export const notFound = () => fail("Playlist não encontrada.", 404);

export function dbFailure(error: DbError) {
  if (error.code === "PGRST205" || error.code === "42P01") return fail("Playlists ainda não configuradas. Rode o arquivo supabase/playlists.sql no Supabase.", 503);
  // Recusado pelo banco: a playlist é de outra pessoa ou acabou de ser excluída.
  if (error.code === "42501" || error.code === "23503") return notFound();
  console.error("Falha nas playlists:", error.code, error.message);
  return fail("Não foi possível acessar suas playlists. Tente novamente.", 502);
}

/** Confere o login (e o id, se houver) e entrega o cliente que age em nome do usuário. */
export async function withUser(run: (supabase: Client) => Promise<Response>, id?: string) {
  const supabase = isConfigured() ? await supabaseServer() : null;
  if (!supabase || !(await hasUser(supabase))) return fail("Faça login para continuar.", 401);
  if (id !== undefined && !UUID.test(id)) return notFound();
  return run(supabase);
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => null);
  return body && typeof body === "object" ? body : {};
}

/** Nome sem espaços nas pontas, ou null se for inválido. */
export function playlistName(value: unknown) {
  const name = typeof value === "string" ? value.trim() : "";
  return name && [...name].length <= 80 ? name : null;
}

/** Só as playlists do próprio usuário: o filtro é feito pelas regras do banco (RLS). */
export async function listPlaylists(supabase: Client): Promise<{ playlists: Playlist[] } | { error: DbError }> {
  const { data, error } = await supabase.from("playlists").select("id, name").order("created_at").order("id");
  if (error) return { error };
  const playlists: Playlist[] = data.map(({ id, name }) => ({ id, name, tracks: [] }));
  const byId = new Map(playlists.map(playlist => [playlist.id, playlist]));
  for (let last = 0; playlists.length;) {
    const page = await supabase.from("playlist_tracks").select("id, playlist_id, track_id").gt("id", last).order("id").limit(PAGE);
    if (page.error) return { error: page.error };
    for (const row of page.data) byId.get(row.playlist_id)?.tracks.push(row.track_id);
    if (page.data.length < PAGE) break;
    last = page.data[page.data.length - 1].id;
  }
  return { playlists };
}
