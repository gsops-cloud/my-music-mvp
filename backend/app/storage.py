from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import PurePosixPath
from typing import Any

from azure.core.exceptions import AzureError, ClientAuthenticationError, ResourceNotFoundError
from azure.storage.blob import BlobSasPermissions, BlobServiceClient, generate_blob_sas

from .config import settings

# Extensão -> tipo enviado ao navegador (arquivos subidos ao Azure
# costumam ficar como application/octet-stream).
AUDIO_TYPES = {
    ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac",
    ".wav": "audio/wav", ".flac": "audio/flac", ".ogg": "audio/ogg",
    ".oga": "audio/ogg", ".opus": "audio/ogg", ".wma": "audio/x-ms-wma",
    ".aiff": "audio/aiff", ".aif": "audio/aiff", ".alac": "audio/mp4",
}
LINK_DURATION = timedelta(hours=6)


class StorageError(Exception):
    pass


@lru_cache
def _service() -> BlobServiceClient:
    if not settings.azure_storage_connection_string:
        raise StorageError("Configure AZURE_STORAGE_CONNECTION_STRING no arquivo .env.")
    try:
        return BlobServiceClient.from_connection_string(
            settings.azure_storage_connection_string,
            retry_total=2, connection_timeout=10, read_timeout=30,
        )
    except ValueError:
        raise StorageError("AZURE_STORAGE_CONNECTION_STRING inválida. Copie de novo no portal do Azure.")


def audio_type(name: str) -> str | None:
    return AUDIO_TYPES.get(PurePosixPath(name).suffix.lower())


def list_tracks() -> list[dict[str, Any]]:
    container = _service().get_container_client(settings.azure_container)
    tracks = []
    try:
        for blob in container.list_blobs():
            if not audio_type(blob.name):
                continue
            path, _, name = blob.name.rpartition("/")
            tracks.append({"id": blob.name, "name": name, "path": path, "size": blob.size})
    except ResourceNotFoundError:
        raise StorageError(f"Contêiner '{settings.azure_container}' não encontrado no Azure.")
    except ClientAuthenticationError:
        raise StorageError("O Azure recusou a chave de acesso. Atualize a cadeia de conexão no .env.")
    except AzureError as exc:
        raise StorageError(f"Falha ao acessar o Azure: {type(exc).__name__}")
    return sorted(tracks, key=lambda t: t["id"].casefold())


def stream_url(name: str) -> str:
    """Link temporário, somente de leitura e válido para uma única música."""
    service = _service()
    sas = generate_blob_sas(
        account_name=service.account_name,
        container_name=settings.azure_container,
        blob_name=name,
        account_key=service.credential.account_key,
        permission=BlobSasPermissions(read=True),
        expiry=datetime.now(timezone.utc) + LINK_DURATION,
        content_type=audio_type(name),
    )
    return f"{service.get_blob_client(settings.azure_container, name).url}?{sas}"
