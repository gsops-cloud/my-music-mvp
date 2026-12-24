import { BlobSASPermissions, BlobServiceClient, RestError } from "@azure/storage-blob";

export type Track = { id: string; name: string; path: string; size: number };

// Extensão -> tipo enviado ao navegador (arquivos subidos ao Azure
// costumam ficar como application/octet-stream).
const AUDIO_TYPES: Record<string, string> = {
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav",
  flac: "audio/flac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg",
  wma: "audio/x-ms-wma", aiff: "audio/aiff", aif: "audio/aiff", alac: "audio/mp4",
};
const LINK_DURATION_MS = 6 * 60 * 60 * 1000;

export class StorageError extends Error {}

export const containerName = () => process.env.AZURE_CONTAINER || "musicas";

export function audioType(name: string): string | undefined {
  const extension = /\.([^./]+)$/.exec(name)?.[1].toLowerCase();
  return extension && Object.hasOwn(AUDIO_TYPES, extension) ? AUDIO_TYPES[extension] : undefined;
}

function container() {
  const connection = process.env.AZURE_STORAGE_CONNECTION_STRING;
  if (!connection) throw new StorageError("Configure AZURE_STORAGE_CONNECTION_STRING.");
  try {
    return BlobServiceClient.fromConnectionString(connection, { retryOptions: { maxTries: 2 } })
      .getContainerClient(containerName());
  } catch {
    throw new StorageError("AZURE_STORAGE_CONNECTION_STRING inválida. Copie de novo no portal do Azure.");
  }
}

export async function listTracks(): Promise<Track[]> {
  const client = container();
  const tracks: Track[] = [];
  try {
    for await (const blob of client.listBlobsFlat()) {
      if (!audioType(blob.name)) continue;
      const cut = blob.name.lastIndexOf("/");
      tracks.push({
        id: blob.name, name: blob.name.slice(cut + 1),
        path: cut < 0 ? "" : blob.name.slice(0, cut), size: blob.properties.contentLength ?? 0,
      });
    }
  } catch (error) {
    const status = error instanceof RestError ? error.statusCode : undefined;
    if (status === 404) throw new StorageError(`Contêiner "${containerName()}" não encontrado no Azure.`);
    if (status === 401 || status === 403) throw new StorageError("O Azure recusou a chave de acesso. Atualize a cadeia de conexão.");
    console.error("Falha ao listar o Azure:", error instanceof Error ? error.name : "desconhecida", status);
    throw new StorageError("Não foi possível acessar o Azure. Tente novamente.");
  }
  const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
  return tracks.sort((a, b) => collator.compare(a.id, b.id));
}

/** Link temporário, somente de leitura e válido para uma única música. */
export function streamUrl(name: string): Promise<string> {
  return container().getBlobClient(name).generateSasUrl({
    permissions: BlobSASPermissions.parse("r"),
    expiresOn: new Date(Date.now() + LINK_DURATION_MS),
    contentType: audioType(name),
  });
}
