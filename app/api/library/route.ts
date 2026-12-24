import { isLoggedIn } from "../../../lib/auth";
import { StorageError, containerName, listTracks } from "../../../lib/storage";

export async function GET() {
  if (!(await isLoggedIn())) return Response.json({ detail: "Faça login para continuar." }, { status: 401 });
  try {
    const tracks = await listTracks();
    return Response.json({ container: containerName(), count: tracks.length, tracks }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof StorageError) return Response.json({ detail: error.message }, { status: 502 });
    throw error;
  }
}
