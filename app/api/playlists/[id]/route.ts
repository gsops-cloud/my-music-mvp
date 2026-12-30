import { badRequest, dbFailure, notFound, playlistName, readBody, withUser } from "../../../../lib/playlists";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  return withUser(async supabase => {
    const name = playlistName((await readBody(request)).name);
    if (!name) return badRequest("Dê um nome de até 80 letras para a playlist.");
    const { data, error } = await supabase.from("playlists").update({ name }).eq("id", id).select("id, name").maybeSingle();
    if (error) return dbFailure(error);
    return data ? Response.json(data) : notFound();
  }, id);
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  return withUser(async supabase => {
    const { error } = await supabase.from("playlists").delete().eq("id", id);
    return error ? dbFailure(error) : new Response(null, { status: 204 });
  }, id);
}
