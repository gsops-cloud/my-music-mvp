"use client";

import { useEffect, useRef, useState } from "react";

const FLAT = { gain: 0, bass: 0, mid: 0, treble: 0, pan: 0 };
type Effects = typeof FLAT;
type Channel = keyof Effects;
type Graph = { context: AudioContext; apply: (effects: Effects) => void };

const CHANNELS: { key: Channel; label: string; limit: number }[] = [
  { key: "gain", label: "Ganho", limit: 12 },
  { key: "bass", label: "Graves", limit: 12 },
  { key: "mid", label: "Médios", limit: 12 },
  { key: "treble", label: "Agudos", limit: 12 },
];
const STORAGE_KEY = "mesa-de-som";

const decibels = (value: number) => `${value > 0 ? "+" : ""}${value} dB`;
const panText = (value: number) => value === 0 ? "Centro" : `${Math.abs(value)}% ${value < 0 ? "esq." : "dir."}`;
const isFlat = (effects: Effects) => Object.values(effects).every(value => value === 0);
const between = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && value >= min && value <= max ? value : fallback;

function buildGraph(audio: HTMLAudioElement): Graph {
  const context = new AudioContext();
  const filter = (type: BiquadFilterType, frequency: number) => new BiquadFilterNode(context, { type, frequency, Q: 0.7 });
  const bass = filter("lowshelf", 200), mid = filter("peaking", 1000), treble = filter("highshelf", 4000);
  const gain = new GainNode(context), pan = new StereoPannerNode(context);
  // Limitador: segura os picos para o ganho alto não estourar o som.
  const limiter = new DynamicsCompressorNode(context, { threshold: -1, knee: 0, ratio: 20, attack: 0.003, release: 0.25 });
  context.createMediaElementSource(audio).connect(bass).connect(mid).connect(treble)
    .connect(gain).connect(pan).connect(limiter).connect(context.destination);
  // Transição curta para não dar estalo ao mover o controle.
  const set = (param: AudioParam, value: number) => param.setTargetAtTime(value, context.currentTime, 0.015);
  return {
    context,
    apply: effects => {
      set(bass.gain, effects.bass); set(mid.gain, effects.mid); set(treble.gain, effects.treble);
      set(gain.gain, 10 ** (effects.gain / 20)); set(pan.pan, effects.pan / 100);
    },
  };
}

type Props = { src: string; onPrevious: () => void; onNext: () => void; onFail: () => void };

export default function Deck({ src, onPrevious, onNext, onFail }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const graph = useRef<Graph | null>(null);
  const corsWorks = useRef(false);
  const [open, setOpen] = useState(false);
  const [volume, setVolume] = useState(1);
  const [effects, setEffects] = useState<Effects>(FLAT);
  const [ready, setReady] = useState(false);
  // Os efeitos exigem que o Azure libere este site (CORS). Se ele não liberar,
  // o player recarrega a música sem efeitos, em vez de parar de tocar.
  const [plain, setPlain] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      setVolume(between(saved.volume, 0, 1, 1));
      setEffects({
        gain: between(saved.gain, -12, 12, 0), bass: between(saved.bass, -12, 12, 0),
        mid: between(saved.mid, -12, 12, 0), treble: between(saved.treble, -12, 12, 0),
        pan: between(saved.pan, -100, 100, 0),
      });
    } catch { /* Sem ajustes salvos: usa o padrão. */ }
    setReady(true);
    return () => { graph.current?.context.close(); graph.current = null; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ volume, ...effects })); } catch { /* Navegação privada. */ }
  }, [ready, volume, effects]);

  useEffect(() => { if (ready && audio.current) audio.current.volume = volume; }, [ready, volume, plain]);

  // O som só passa pela mesa depois do primeiro ajuste; até lá, toca direto.
  function sync(next: Effects) {
    if (!audio.current || !corsWorks.current) return;
    if (!graph.current) {
      if (isFlat(next)) return;
      graph.current = buildGraph(audio.current);
    }
    graph.current.apply(next);
    if (graph.current.context.state !== "running") graph.current.context.resume().catch(() => {});
  }

  function change(next: Effects) { setEffects(next); sync(next); }

  function handleError() {
    if (!plain && !corsWorks.current) { setPlain(true); return; }
    if (plain) setPlain(false);
    onFail();
  }

  return (
    <>
      <button className="secondary" onClick={onPrevious}>Anterior</button>
      <audio key={plain ? "plain" : "effects"} ref={audio} controls autoPlay
        crossOrigin={plain ? undefined : "anonymous"} src={src}
        onLoadedMetadata={() => { if (!plain) corsWorks.current = true; }}
        onPlay={() => sync(effects)}
        onVolumeChange={event => { if (ready) setVolume(event.currentTarget.volume); }}
        onEnded={onNext} onError={handleError}/>
      <button className="secondary" onClick={onNext}>Próxima</button>
      <button className="secondary" aria-expanded={open} aria-controls="mixer" onClick={() => setOpen(!open)}>Mesa de som</button>

      {open && <section id="mixer" className="mixer" aria-label="Mesa de som">
        <div className="faders">
          <label className="fader">
            <output>{Math.round(volume * 100)}%</output>
            <input type="range" min={0} max={100} value={Math.round(volume * 100)}
              onChange={event => setVolume(Number(event.target.value) / 100)}/>
            Volume
          </label>
          {CHANNELS.map(({ key, label, limit }) => (
            <label className="fader" key={key}>
              <output>{decibels(effects[key])}</output>
              <input type="range" min={-limit} max={limit} value={effects[key]} disabled={plain}
                aria-valuetext={decibels(effects[key])}
                onChange={event => change({ ...effects, [key]: Number(event.target.value) })}/>
              {label}
            </label>
          ))}
        </div>
        <label className="pan">
          <span>Balanço <output>{panText(effects.pan)}</output></span>
          <input type="range" min={-100} max={100} step={10} value={effects.pan} disabled={plain}
            aria-valuetext={panText(effects.pan)}
            onChange={event => change({ ...effects, pan: Number(event.target.value) })}/>
        </label>
        {plain
          ? <p className="muted">Só o volume está disponível: falta liberar este site no CORS do Azure.</p>
          : <button className="secondary" onClick={() => change(FLAT)} disabled={isFlat(effects)}>Zerar ajustes</button>}
      </section>}
    </>
  );
}
