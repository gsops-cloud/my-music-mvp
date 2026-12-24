from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse

from .config import settings
from .storage import StorageError, audio_type, list_tracks, stream_url

app = FastAPI(title="My Music API", version="0.3.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET"],
)


@app.get("/health")
def health():
    return {"status": "ok", "service": "my-music-api", "version": app.version}


@app.get("/api/library")
def library():
    try:
        tracks = list_tracks()
    except StorageError as exc:
        raise HTTPException(502, str(exc))
    return {"container": settings.azure_container, "count": len(tracks), "tracks": tracks}


@app.get("/api/stream")
def stream(name: str):
    if not audio_type(name):
        raise HTTPException(404, "Música não encontrada.")
    try:
        # O navegador toca direto do Azure; a chave da conta nunca sai do backend.
        return RedirectResponse(stream_url(name), headers={"Cache-Control": "no-store"})
    except StorageError as exc:
        raise HTTPException(502, str(exc))
