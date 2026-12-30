import { badRequest, dbFailure, readBody, withUser } from "../../../../../lib/playlists";
import { audioType } from "../../../../../lib/storage";

type Context = { params: Promise<{ id: string }> };

async function trackFrom(request: Request) {
  const { track } = await readBody(request);
  return typeof track === "string" && track.length <= 1024 && audioType(track) ? track : null;
}

// Grava uma música por vez, então o mesmo usuário pode editar em dois aparelhos sem um apagar o que o outro fez.
export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  return withUser(async supabase => {
    const track = await trackFrom(request);
    if (!track) return badRequest("Música inválida.");
    const { error } = await supabase.from("playlist_tracks")
      .upsert({ playlist_id: id, track_id: track }, { onConflict: "playlist_id,track_id", ignoreDuplicates: true });
    return error ? dbFailure(error) : new Response(null, { status: 204 });
  }, id);
}

export async function DELETE(request: Request, { params }: Context) {
  const { id } = await params;
  return withUser(async supabase => {
    const track = await trackFrom(request);
    if (!track) return badRequest("Música inválida.");
    const { error } = await supabase.from("playlist_tracks").delete().eq("playlist_id", id).eq("track_id", track);
    return error ? dbFailure(error) : new Response(null, { status: 204 });
  }, id);
}
