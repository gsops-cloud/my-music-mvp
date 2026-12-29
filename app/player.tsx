"use client";

import { useEffect, useMemo, useState } from "react";

import Deck from "./deck";
import type { Track } from "../lib/storage";

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const label = (folder: string) => { const name = folder.split("/").pop() || ""; return name.charAt(0).toUpperCase() + name.slice(1); };
const inside = (track: Track, folder: string) => !folder || track.path === folder || track.path.startsWith(`${folder}/`);
const plural = (count: number) => `${count} ${count === 1 ? "música" : "músicas"}`;
const link = (folder: string) => `#/${folder.split("/").map(encodeURIComponent).join("/")}`;
function folderFromHash() {
  try { return decodeURIComponent(window.location.hash.replace(/^#\/?/, "")); } catch { return ""; }
}
const title = (track: Track) => track.name.replace(/\.[^.]+$/, "");

export default function Player() {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [current, setCurrent] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [folder, setFolder] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true); setStatus("");
    try {
      const response = await fetch(`/api/library`);
      if (response.status === 401) { window.location.assign("/login"); return; }
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Falha ao ler a biblioteca.");
      setTracks(data.tracks);
      if (!data.count) setStatus(`Nenhuma música no contêiner "${data.container}" ainda.`);
    } catch (error) {
      setStatus(error instanceof TypeError ? "O servidor não respondeu. Verifique sua conexão."
        : error instanceof Error ? error.message : "Erro inesperado.");
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  // A pasta aberta fica no endereço (#/forro), então o botão Voltar do navegador funciona.
  useEffect(() => {
    const sync = () => { setFolder(folderFromHash()); setSearch(""); window.scrollTo(0, 0); };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);


  const searching = search.trim() !== "";

  // Com busca: tudo que combina dentro da pasta aberta e subpastas. Sem busca: só as músicas da própria pasta.
  const visible = useMemo(() => {
    const term = normalize(search.trim());
    return tracks.filter(track => term
      ? inside(track, folder) && normalize(track.id).includes(term)
      : track.path === folder);
  }, [tracks, search, folder]);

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
  function play(track: Track, list: Track[]) { setStatus(""); setQueue(list); setCurrent(track); }

  // No fim da fila, segue para a próxima pasta; depois da última, volta à primeira.
  function skip(step: 1 | -1) {
    if (!current) return;
    const next = queue[queue.findIndex(track => track.id === current.id) + step];
    if (next) { play(next, queue); return; }
    const paths = [...new Set(tracks.map(track => track.path))];
    const path = paths.at((paths.indexOf(current.path) + step) % paths.length);
    const list = tracks.filter(track => track.path === path);
    if (list.length) play(list[step > 0 ? 0 : list.length - 1], list);
  }

  return (
    <main>
      <header>
        <div className="brand">MY<span>MUSIC</span></div>
        <div className="menu">
          <button className="secondary" onClick={load} disabled={loading}>{loading ? "Lendo..." : "Atualizar"}</button>
          <form action="/auth/logout" method="post"><button className="secondary">Sair</button></form>
        </div>
      </header>
      {folder && <a className="back" href={link(parent)}>← {parent ? label(parent) : "Todas as pastas"}</a>}
      <h1>{folder ? label(folder) : "Sua música."}</h1>
      <input type="search" aria-label="Buscar música" placeholder={folder ? `Buscar em ${label(folder)}` : "Buscar em todas as pastas"}
        value={search} onChange={event => setSearch(event.target.value)}/>
      <div className="status" role="status">{loading ? "Lendo suas músicas..." : status}</div>

      {!searching && folders.length > 0 && <nav className="folders" aria-label="Pastas">
        {folders.map(([path, count]) => (
          <a key={path} className="folder" href={link(path)}><strong>{label(path)}</strong><small>{plural(count)}</small></a>
        ))}
      </nav>}

      {!loading && tracks.length > 0 && !visible.length && (searching || !folders.length) &&
        <p className="muted">{searching ? "Nenhuma música encontrada." : "Esta pasta não existe ou está vazia."}</p>}

      {visible.length > 0 && <section className="panel">
        <div className="muted">{plural(visible.length)}</div>
        {visible.map(track => (
          <button key={track.id} className={`track ${track.id === current?.id ? "active" : ""}`} onClick={() => play(track, visible)}>
            <strong>{title(track)}</strong>{searching && <small>{track.path}</small>}
          </button>
        ))}
      </section>}

      {current && <footer className="player">
        <div className="now"><strong>{title(current)}</strong><small>{current.path}</small></div>
        <Deck src={`/api/stream?name=${encodeURIComponent(current.id)}`} title={title(current)} folder={label(current.path)} onSkip={skip}
          onFail={() => setStatus(`Não foi possível tocar "${current.name}". O navegador pode não aceitar esse formato.`)}/>
      </footer>}
    </main>
  );
}
