"use client";

import { useEffect, useMemo, useState } from "react";

import Deck from "./deck";
import type { Playlist } from "../lib/playlists";
import type { Track } from "../lib/storage";

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const label = (folder: string) => { const name = folder.split("/").pop() || ""; return name.charAt(0).toUpperCase() + name.slice(1); };
const inside = (track: Track, folder: string) => !folder || track.path === folder || track.path.startsWith(`${folder}/`);
const plural = (count: number) => `${count} ${count === 1 ? "música" : "músicas"}`;
const encodePath = (folder: string) => folder.split("/").map(encodeURIComponent).join("/");
const link = (folder: string) => `#/${encodePath(folder)}`;
// Endereços: #/pasta (ouvir), #playlist=id (ver a playlist) e #playlist=id/pasta (escolher músicas para ela).
const PLAYLIST_HASH = "#playlist=";
const playlistLink = (id: string) => PLAYLIST_HASH + id;
const pickLink = (id: string, folder = "") => `${PLAYLIST_HASH}${id}/${encodePath(folder)}`;
function readHash() {
  const hash = window.location.hash;
  const decode = (path: string) => { try { return decodeURIComponent(path); } catch { return ""; } };
  if (!hash.startsWith(PLAYLIST_HASH)) return { id: "", picking: false, folder: decode(hash.replace(/^#\/?/, "")) };
  const [id, ...path] = hash.slice(PLAYLIST_HASH.length).split("/");
  return { id, picking: path.length > 0, folder: decode(path.join("/")) };
}
const title = (track: Track) => track.name.replace(/\.[^.]+$/, "");

const MODES_KEY = "modo-de-tocar";
function shuffled<T>(list: T[]) {
  const mixed = [...list];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  return mixed;
}
/** Embaralha deixando a música em primeiro lugar. */
const shuffledFrom = (track: Track, list: Track[]) => [track, ...shuffled(list.filter(item => item.id !== track.id))];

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

const ICONS = {
  repeat: "m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3",
  shuffle: "m18 14 4 4-4 4M18 2l4 4-4 4M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22M2 6h1.972a4 4 0 0 1 3.6 2.2M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45",
};

function ModeButton({ icon, label, hint, on, onClick }: { icon: keyof typeof ICONS; label: string; hint: string; on: boolean; onClick: () => void }) {
  return (
    <button className="mode" aria-label={label} aria-pressed={on} title={hint} onClick={onClick}>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[icon]}/></svg>
    </button>
  );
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
  const [picking, setPicking] = useState(false); // Escolhendo músicas para a playlist aberta.
  const [sending, setSending] = useState(false); // Painel "adicionar à playlist" do player.
  const [playingId, setPlayingId] = useState(""); // Playlist de onde vem a música atual.
  const [modes, setModes] = useState({ shuffle: false, repeat: false });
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

  useEffect(() => {
    load();
    try {
      const saved = JSON.parse(localStorage.getItem(MODES_KEY) || "{}");
      setModes({ shuffle: saved.shuffle === true, repeat: saved.repeat === true });
    } catch { /* Sem escolha salva: usa o padrão. */ }
  }, []);

  // A pasta aberta fica no endereço (#/forro), então o botão Voltar do navegador funciona.
  useEffect(() => {
    const sync = () => {
      const place = readHash();
      setFolder(place.folder); setOpenId(place.id); setPicking(place.picking);
      setSearch(""); window.scrollTo(0, 0);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const searching = search.trim() !== "";
  const playlist = playlists?.find(item => item.id === openId);

  const tracksById = useMemo(() => new Map(tracks.map(track => [track.id, track])), [tracks]);
  // Músicas apagadas ou renomeadas no Azure ficam de fora.
  const songsOf = (list: Playlist) => list.tracks.flatMap(id => tracksById.get(id) ?? []);

  // Na playlist: as músicas dela. Ao escolher músicas, vale a navegação por pastas, igual à de ouvir.
  // Na pasta com busca: tudo que combina nela e nas subpastas. Sem busca: só as músicas da própria pasta.
  const visible = useMemo(() => {
    const term = normalize(search.trim());
    const matches = (track: Track) => normalize(track.id).includes(term);
    if (openId && !picking) return playlist ? songsOf(playlist).filter(matches) : [];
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
  function start(track: Track, list: Track[], from = "") { setStatus(""); setQueue(list); setCurrent(track); setPlayingId(from); }
  function play(track: Track, list: Track[], from = "") { start(track, modes.shuffle ? shuffledFrom(track, list) : list, from); }

  // A fila atual, já com o que foi adicionado ou removido da playlist enquanto ela tocava.
  function currentQueue(playing: Track) {
    const source = playlists?.find(item => item.id === playingId);
    if (!source) return queue;
    const songs = songsOf(source);
    const wanted = new Set(songs.map(track => track.id)), queued = new Set(queue.map(track => track.id));
    return [...queue.filter(track => track.id === playing.id || wanted.has(track.id)), ...songs.filter(track => !queued.has(track.id))];
  }

  // No fim da playlist, ou da pasta com "Repetir pasta", recomeça. Senão, segue para a próxima pasta; depois da última, volta à primeira.
  function skip(step: 1 | -1) {
    if (!current) return;
    const list = currentQueue(current);
    const next = list[list.findIndex(track => track.id === current.id) + step];
    if (next) { start(next, list, playingId); return; }
    if (playingId || modes.repeat) {
      if (step < 0) { start(list[list.length - 1], list, playingId); return; }
      // Nova rodada em outra ordem, com a música que acabou de tocar por último.
      const round = modes.shuffle ? [...shuffledFrom(current, list).slice(1), current] : list;
      start(round[0], round, playingId);
      return;
    }
    const paths = [...new Set(tracks.map(track => track.path))];
    const path = paths.at((paths.indexOf(current.path) + step) % paths.length);
    const inFolder = tracks.filter(track => track.path === path);
    const order = modes.shuffle ? shuffled(inFolder) : inFolder;
    if (order.length) start(order[step > 0 ? 0 : order.length - 1], order);
  }

  function changeModes(next: typeof modes) {
    setModes(next);
    try { localStorage.setItem(MODES_KEY, JSON.stringify(next)); } catch { /* Navegação privada. */ }
    if (!current || next.shuffle === modes.shuffle) return;
    // Reordena a fila sem interromper a música atual.
    const list = currentQueue(current);
    if (next.shuffle) { setQueue(shuffledFrom(current, list)); return; }
    const source = playlists?.find(item => item.id === playingId);
    const position = new Map((source ? source.tracks : tracks.map(track => track.id)).map((id, index) => [id, index]));
    setQueue([...list].sort((one, other) => (position.get(one.id) ?? 0) - (position.get(other.id) ?? 0)));
  }

  // Com uma música, a playlist nova já nasce com ela; sem, abre as pastas para escolher.
  async function createPlaylist(event: React.FormEvent<HTMLFormElement>, track?: Track) {
    event.preventDefault();
    const form = event.currentTarget;
    setStatus("");
    try {
      const created: Playlist = await api("/api/playlists", "POST", { name: new FormData(form).get("name") });
      setPlaylists(list => [...(list ?? []), created]);
      form.reset();
      if (track) await toggleTrack(created, track);
      else window.location.hash = pickLink(created.id);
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
    : !openId || picking && playlist ? "Esta pasta não existe ou está vazia."
    : playlist ? "Esta playlist está vazia. Clique em Adicionar músicas."
    : playlists ? "Esta playlist não existe." : "";

  const browsing = !openId || picking && playlist !== undefined; // Navegando por pastas, para ouvir ou escolher.
  const folderLink = (path: string) => openId ? pickLink(openId, path) : link(path);
  const back = !openId || folder ? { href: folderLink(parent), text: parent ? label(parent) : openId ? "Todas as pastas" : "Início" }
    : picking ? { href: playlistLink(openId), text: playlist?.name ?? "Playlist" } : { href: link(""), text: "Início" };

  return (
    <main>
      <header>
        <div className="brand">MY<span>MUSIC</span></div>
        <div className="menu">
          <button className="secondary" onClick={load} disabled={loading}>{loading ? "Lendo..." : "Atualizar"}</button>
          <form action="/auth/logout" method="post"><button className="secondary">Sair</button></form>
        </div>
      </header>
      {(folder || openId) && <a className="back" href={back.href}>← {back.text}</a>}
      <h1>{heading}</h1>
      {playlist && <div className="menu actions">
        <a className="button primary" href={picking ? playlistLink(openId) : pickLink(openId)}>{picking ? "Concluir" : "Adicionar músicas"}</a>
        <button className="secondary" onClick={() => renamePlaylist(playlist)}>Renomear</button>
        <button className="secondary" onClick={() => deletePlaylist(playlist)}>Excluir</button>
      </div>}
      <input type="search" aria-label="Buscar música" placeholder={placeholder}
        value={search} onChange={event => setSearch(event.target.value)}/>
      <div className="status" role="status">{loading ? "Lendo suas músicas..." : status}</div>

      {playlistsError && (openId || !folder) && <p className="error" role="alert">{playlistsError}</p>}

      {!searching && !folder && !openId && playlists && <section aria-labelledby="playlists">
        <h2 id="playlists">Minhas playlists</h2>
        <form className="create" onSubmit={event => createPlaylist(event)}>
          <input name="name" aria-label="Nome da nova playlist" placeholder="Nome da nova playlist" maxLength={80} required/>
          <button className="primary">Criar playlist</button>
        </form>
        {playlists.length > 0 && <nav className="folders" aria-label="Playlists">
          {playlists.map(item => (
            <a key={item.id} className="folder" href={playlistLink(item.id)}><strong>{item.name}</strong><small>{plural(tracks.length ? songsOf(item).length : item.tracks.length)}</small></a>
          ))}
        </nav>}
      </section>}

      {!searching && !folder && browsing && folders.length > 0 && <h2>{picking ? "Escolha uma pasta" : "Pastas"}</h2>}
      {picking && folder && <h2>{label(folder)}</h2>}
      {!searching && browsing && folders.length > 0 && <nav className="folders" aria-label="Pastas">
        {folders.map(([path, count]) => (
          <a key={path} className="folder" href={folderLink(path)}><strong>{label(path)}</strong><small>{plural(count)}</small></a>
        ))}
      </nav>}

      {!loading && tracks.length > 0 && !visible.length && (searching || !browsing || !folders.length) &&
        <p className="muted">{emptyMessage}</p>}

      {visible.length > 0 && <section className="panel">
        <div className="muted">{plural(visible.length)}</div>
        {playlist && picking && visible.map(track => {
          const chosen = playlist.tracks.includes(track.id);
          return (
            <button key={track.id} className={`track pick ${chosen ? "chosen" : ""}`} aria-pressed={chosen} onClick={() => toggleTrack(playlist, track)}>
              <span aria-hidden="true">{chosen ? "✓" : "+"}</span>
              <div><strong>{title(track)}</strong>{searching && <small>{track.path}</small>}</div>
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
        <div className="modes">
          {!playingId && <ModeButton icon="repeat" label="Repetir pasta" on={modes.repeat}
            hint={modes.repeat ? "Repetir pasta: ligado" : "Repetir pasta: desligado (segue para a próxima)"}
            onClick={() => changeModes({ ...modes, repeat: !modes.repeat })}/>}
          <ModeButton icon="shuffle" label="Aleatório" on={modes.shuffle} hint={`Aleatório: ${modes.shuffle ? "ligado" : "desligado"}`}
            onClick={() => changeModes({ ...modes, shuffle: !modes.shuffle })}/>
          <button className="secondary" aria-expanded={sending} aria-controls="send" onClick={() => setSending(!sending)}>+ Playlist</button>
        </div>
        {sending && <section id="send" className="send" aria-label="Adicionar à playlist">
          <div className="send-title"><strong>Adicionar &quot;{title(current)}&quot; à playlist</strong>
            <button className="remove" aria-label="Fechar" onClick={() => setSending(false)}>✕</button></div>
          {(status || playlistsError) && <p className="error" role="alert">{status || playlistsError}</p>}
          {playlists?.map(item => {
            const chosen = item.tracks.includes(current.id);
            return (
              <button key={item.id} className={`track pick ${chosen ? "chosen" : ""}`} aria-pressed={chosen} onClick={() => toggleTrack(item, current)}>
                <span aria-hidden="true">{chosen ? "✓" : "+"}</span><strong>{item.name}</strong>
              </button>
            );
          })}
          {playlists && <form className="create" onSubmit={event => createPlaylist(event, current)}>
            <input name="name" aria-label="Nova playlist com esta música" placeholder="Nova playlist com esta música" maxLength={80} required/>
            <button className="primary">Criar</button>
          </form>}
        </section>}
        <Deck src={`/api/stream?name=${encodeURIComponent(current.id)}`} title={title(current)} folder={playingName ?? label(current.path)} onSkip={skip}
          onFail={() => setStatus(`Não foi possível tocar "${current.name}". O navegador pode não aceitar esse formato.`)}/>
      </footer>}
    </main>
  );
}
