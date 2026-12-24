import type { NextRequest } from "next/server";
import { isLoggedIn } from "../../../lib/auth";
import { StorageError, audioType, streamUrl } from "../../../lib/storage";

export async function GET(request: NextRequest) {
  if (!(await isLoggedIn())) return Response.json({ detail: "Faça login para continuar." }, { status: 401 });
  const name = request.nextUrl.searchParams.get("name") || "";
  if (!audioType(name)) return Response.json({ detail: "Música não encontrada." }, { status: 404 });
  try {
    // O navegador toca direto do Azure; a chave da conta nunca sai do servidor.
    return new Response(null, { status: 307, headers: { Location: await streamUrl(name), "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof StorageError) return Response.json({ detail: error.message }, { status: 502 });
    throw error;
  }
}
