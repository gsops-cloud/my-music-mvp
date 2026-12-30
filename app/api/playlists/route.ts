import { badRequest, dbFailure, listPlaylists, playlistName, readBody, withUser } from "../../../lib/playlists";

export async function GET() {
  return withUser(async supabase => {
    const result = await listPlaylists(supabase);
    if ("error" in result) return dbFailure(result.error);
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  });
}

export async function POST(request: Request) {
  return withUser(async supabase => {
    const name = playlistName((await readBody(request)).name);
    if (!name) return badRequest("Dê um nome de até 80 letras para a playlist.");
    const { data, error } = await supabase.from("playlists").insert({ name }).select("id, name").single();
    if (error) return dbFailure(error);
    return Response.json({ ...data, tracks: [] }, { status: 201 });
  });
}
