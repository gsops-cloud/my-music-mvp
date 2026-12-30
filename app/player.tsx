"use client";

import { useEffect, useMemo, useState } from "react";

import Deck from "./deck";
import type { Playlist } from "../lib/playlists";
import type { Track } from "../lib/storage";

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const label = (folder: string) => { const name = folder.split("/").pop() || ""; return name.charAt(0).toUpperCase() + name.slice(1); };
const inside = (track: Track, folder: string) => !folder || track.path === folder || track.path.startsWith(`${folder}/`);
const plural = (count: number) => `${count} ${count === 1 ? "música" : "músicas"}`;
const link = (folder: string) => `#/${folder.split("/").map(encodeURIComponent).join("/")}`;
const PLAYLIST_HASH = "#playlist=";
const playlistLink = (id: string) => PLAYLIST_HASH + id;
const playlistFromHash = () => window.location.hash.startsWith(PLAYLIST_HASH) ? window.location.hash.slice(PLAYLIST_HASH.length) : "";
function folderFromHash() {
  if (playlistFromHash()) return "";
  try { return decodeURIComponent(window.location.hash.replace(/^#\/?/, "")); } catch { return ""; }
}
const title = (track: Track) => track.name.replace(/\.[^.]+$/, "");

const problem = (error: unknown) => error instanceof TypeError ? "O servidor não respondeu. Verifique sua conexão."
  : error instanceof Error ? error.message : "Erro inesperado.";

async function api(path: string, method = "GET", body?: object) {
  const response = await fetch(path, { method, body: body && JSON.stringify(body), headers: body && { "Content-Type": "application/json" } });
  if (response.status === 401) window.location.assign("/login");
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "Não foi possível concluir. Tente novamente.");
  return data;
}

export default function Player() {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [current, setCurrent] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [folder, setFolder] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [playlists, setPlaylists] = useState<Playlist[] | null>(null);
  const [playlistsError, setPlaylistsError] = useState("");
  const [openId, setOpenId] = useState(""); // Playlist aberta na tela.
  const [pickingId, setPickingId] = useState(""); // Playlist recebendo músicas.
  const [playingId, setPlayingId] = useState(""); // Playlist de onde vem a música atual.
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState<string[]>([]);

  // Separado da biblioteca: se as playlists falharem, as músicas continuam tocando.
  async function loadPlaylists() {
    try {
      setPlaylists((await api("/api/playlists")).playlists);
      setPlaylistsError("");
    } catch (error) { setPlaylistsError(problem(error)); }
  }

  async function load() {
    setLoading(true); setStatus("");
    loadPlaylists();
    try {
      const data = await api("/api/library");
      setTracks(data.tracks);
      if (!data.count) setStatus(`Nenhuma música no contêiner "${data.container}" ainda.`);
    } catch (error) {
      setStatus(problem(error));
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  // A pasta aberta fica no endereço (#/forro), então o botão Voltar do navegador funciona.
  useEffect(() => {
    const sync = () => {
      const id = playlistFromHash();
      setFolder(folderFromHash()); setOpenId(id); setPickingId(picking => picking === id ? id : "");
      setSearch(""); window.scrollTo(0, 0);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const searching = search.trim() !== "";
  const picking = openId !== "" && pickingId === openId;
  const playlist = playlists?.find(item => item.id === openId);

  const tracksById = useMemo(() => new Map(tracks.map(track => [track.id, track])), [tracks]);
  // Músicas apagadas ou renomeadas no Azure ficam de fora.
  const songsOf = (list: Playlist) => list.tracks.flatMap(id => tracksById.get(id) ?? []);

  // Na playlist: as músicas dela ou, ao escolher, a biblioteca toda.
  // Na pasta com busca: tudo que combina nela e nas subpastas. Sem busca: só as músicas da própria pasta.
  const visible = useMemo(() => {
    const term = normalize(search.trim());
    const matches = (track: Track) => normalize(track.id).includes(term);
    if (openId) return (picking ? tracks : playlist ? songsOf(playlist) : []).filter(matches);
    return tracks.filter(track => term
      ? inside(track, folder) && matches(track)
      : track.path === folder);
  }, [tracks, search, folder, openId, picking, playlist]);

  const folders = useMemo(() => {
    const counts = new Map<string, number>();
    const prefix = folder ? `${folder}/` : "";
    for (const track of tracks) {
      if (!track.path || track.path === folder || !inside(track, folder)) continue;
      const child = prefix + track.path.slice(prefix.length).split("/")[0];
      counts.set(child, (counts.get(child) || 0) + 1);
    }
    return [...counts];
  }, [tracks, folder]);

  const parent = folder.split("/").slice(0, -1).join("/");

  // A fila é a lista de onde a música foi escolhida e continua tocando ao navegar por outras pastas.
  function play(track: Track, list: Track[], from = "") { setStatus(""); setQueue(list); setCurrent(track); setPlayingId(from); }

  // No fim da playlist, recomeça. No fim da pasta, segue para a próxima; depois da última, volta à primeira.
  function skip(step: 1 | -1) {
    if (!current) return;
    if (playingId) {
      // Aproveita o que foi adicionado ou removido enquanto a playlist tocava.
      const source = playlists?.find(item => item.id === playingId);
      const songs = source ? songsOf(source) : queue;
      const list = [...queue.filter(track => track.id === current.id || songs.includes(track)), ...songs.filter(track => !queue.includes(track))];
      const next = list.at((list.findIndex(track => track.id === current.id) + step) % list.length);
      if (next) play(next, list, playingId);
      return;
    }
    const next = queue[queue.findIndex(track => track.id === current.id) + step];
    if (next) { play(next, queue); return; }
    const paths = [...new Set(tracks.map(track => track.path))];
    const path = paths.at((paths.indexOf(current.path) + step) % paths.length);
    const list = tracks.filter(track => track.path === path);
    if (list.length) play(list[step > 0 ? 0 : list.length - 1], list);
  }

  async function createPlaylist(event: React.FormEvent) {
    event.preventDefault();
    setStatus("");
    try {
      const created: Playlist = await api("/api/playlists", "POST", { name: newName });
      setPlaylists(list => [...(list ?? []), created]);
      setNewName(""); setPickingId(created.id);
      window.location.hash = playlistLink(created.id);
    } catch (error) { setStatus(problem(error)); }
  }

  async function renamePlaylist({ id, name: before }: Playlist) {
    const name = window.prompt("Novo nome da playlist:", before)?.trim();
    if (!name || name === before) return;
    setStatus("");
    try {
      const saved = await api(`/api/playlists/${id}`, "PATCH", { name });
      setPlaylists(list => list && list.map(item => item.id === id ? { ...item, name: saved.name } : item));
    } catch (error) { setStatus(problem(error)); }
  }

  async function deletePlaylist({ id, name }: Playlist) {
    if (!window.confirm(`Excluir a playlist "${name}"? As músicas continuam na biblioteca.`)) return;
    setStatus("");
    try {
      await api(`/api/playlists/${id}`, "DELETE");
      setPlaylists(list => list && list.filter(item => item.id !== id));
      window.location.hash = "#/";
    } catch (error) { setStatus(problem(error)); }
  }

  // Mostra a mudança na hora e desfaz se o servidor recusar.
  async function toggleTrack({ id, tracks: chosen }: Playlist, track: Track) {
    const key = `${id}/${track.id}`;
    if (saving.includes(key)) return;
    const adding = !chosen.includes(track.id);
    const mark = (add: boolean) => setPlaylists(list => list && list.map(item => item.id !== id ? item
      : { ...item, tracks: [...item.tracks.filter(other => other !== track.id), ...(add ? [track.id] : [])] }));
    setStatus(""); setSaving(keys => [...keys, key]); mark(adding);
    try { await api(`/api/playlists/${id}/tracks`, adding ? "POST" : "DELETE", { track: track.id }); }
    catch (error) { mark(!adding); setStatus(problem(error)); }
    finally { setSaving(keys => keys.filter(other => other !== key)); }
  }

  const playingName = playlists?.find(item => item.id === playingId)?.name;
  const heading = openId ? playlist?.name ?? "Playlist" : folder ? label(folder) : "Sua música.";
  const placeholder = openId && !picking ? "Buscar nesta playlist" : folder ? `Buscar em ${label(folder)}` : "Buscar em todas as pastas";
  const emptyMessage = searching ? "Nenhuma música encontrada."
    : !openId ? "Esta pasta não existe ou está vazia."
    : playlist ? "Esta playlist está vazia. Clique em Adicionar músicas."
    : playlists ? "Esta playlist não existe." : "";

  return (
    <main>
      <header>
        <div className="brand">MY<span>MUSIC</span></div>
        <div className="menu">
          <button className="secondary" onClick={load} disabled={loading}>{loading ? "Lendo..." : "Atualizar"}</button>
          <form action="/auth/logout" method="post"><button className="secondary">Sair</button></form>
        </div>
      </header>
      {(folder || openId) && <a className="back" href={link(parent)}>← {parent ? label(parent) : "Início"}</a>}
      <h1>{heading}</h1>
      {playlist && <div className="menu actions">
        <button className="primary" aria-expanded={picking} onClick={() => { setPickingId(picking ? "" : openId); setSearch(""); }}>{picking ? "Concluir" : "Adicionar músicas"}</button>
        <button className="secondary" onClick={() => renamePlaylist(playlist)}>Renomear</button>
        <button className="secondary" onClick={() => deletePlaylist(playlist)}>Excluir</button>
      </div>}
      <input type="search" aria-label="Buscar música" placeholder={placeholder}
        value={search} onChange={event => setSearch(event.target.value)}/>
      <div className="status" role="status">{loading ? "Lendo suas músicas..." : status}</div>

      {playlistsError && (openId || !folder) && <p className="error" role="alert">{playlistsError}</p>}

      {!searching && !folder && !openId && playlists && <section aria-labelledby="playlists">
        <h2 id="playlists">Minhas playlists</h2>
        <form className="create" onSubmit={createPlaylist}>
          <input aria-label="Nome da nova playlist" placeholder="Nome da nova playlist" maxLength={80} required
            value={newName} onChange={event => setNewName(event.target.value)}/>
          <button className="primary" disabled={!newName.trim()}>Criar playlist</button>
        </form>
        {playlists.length > 0 && <nav className="folders" aria-label="Playlists">
          {playlists.map(item => (
            <a key={item.id} className="folder" href={playlistLink(item.id)}><strong>{item.name}</strong><small>{plural(tracks.length ? songsOf(item).length : item.tracks.length)}</small></a>
          ))}
        </nav>}
      </section>}

      {!searching && !folder && !openId && folders.length > 0 && <h2>Pastas</h2>}
      {!searching && !openId && folders.length > 0 && <nav className="folders" aria-label="Pastas">
        {folders.map(([path, count]) => (
          <a key={path} className="folder" href={link(path)}><strong>{label(path)}</strong><small>{plural(count)}</small></a>
        ))}
      </nav>}

      {!loading && tracks.length > 0 && !visible.length && (searching || openId || !folders.length) &&
        <p className="muted">{emptyMessage}</p>}

      {visible.length > 0 && <section className="panel">
        <div className="muted">{plural(visible.length)}</div>
        {playlist && picking && visible.map(track => {
          const chosen = playlist.tracks.includes(track.id);
          return (
            <button key={track.id} className={`track pick ${chosen ? "chosen" : ""}`} aria-pressed={chosen} onClick={() => toggleTrack(playlist, track)}>
              <span aria-hidden="true">{chosen ? "✓" : "+"}</span>
              <div><strong>{title(track)}</strong><small>{track.path}</small></div>
            </button>
          );
        })}
        {playlist && !picking && visible.map(track => (
          <div key={track.id} className="row">
            <button className={`track ${track.id === current?.id ? "active" : ""}`} onClick={() => play(track, songsOf(playlist), openId)}>
              <strong>{title(track)}</strong><small>{track.path}</small>
            </button>
            <button className="remove" aria-label={`Remover ${title(track)} da playlist`} title="Remover da playlist" onClick={() => toggleTrack(playlist, track)}>✕</button>
          </div>
        ))}
        {!openId && visible.map(track => (
          <button key={track.id} className={`track ${track.id === current?.id ? "active" : ""}`} onClick={() => play(track, visible)}>
            <strong>{title(track)}</strong>{searching && <small>{track.path}</small>}
          </button>
        ))}
      </section>}

      {current && <footer className="player">
        <div className="now"><strong>{title(current)}</strong><small>{playingName ?? current.path}</small></div>
        <Deck src={`/api/stream?name=${encodeURIComponent(current.id)}`} title={title(current)} folder={playingName ?? label(current.path)} onSkip={skip}
          onFail={() => setStatus(`Não foi possível tocar "${current.name}". O navegador pode não aceitar esse formato.`)}/>
      </footer>}
    </main>
  );
}
