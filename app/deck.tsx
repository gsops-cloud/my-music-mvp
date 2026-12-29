"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

const FLAT = { gain: 0, bass: 0, mid: 0, treble: 0, pan: 0 };
type Effects = typeof FLAT;
type Channel = keyof Effects;
type Graph = { context: AudioContext; apply: (effects: Effects) => void; peaks: () => number[] };

const CHANNELS: { key: Channel; label: string; limit: number }[] = [
  { key: "gain", label: "Ganho", limit: 12 },
  { key: "bass", label: "Graves", limit: 12 },
  { key: "mid", label: "Médios", limit: 12 },
  { key: "treble", label: "Agudos", limit: 12 },
];
const STORAGE_KEY = "mesa-de-som";

// Luzes de nível, de cima para baixo. "0" equivale a -12 dBFS, como em mesas reais:
// CLIP acende quando o som passa do máximo e o limitador começa a segurar.
const LEDS = [
  { label: "CLIP", from: 0, color: "red" }, { label: "+6", from: -6, color: "yellow" },
  { label: "0", from: -12, color: "green" }, { label: "-6", from: -18, color: "green" },
  { label: "-20", from: -32, color: "green" }, { label: "∞", from: -60, color: "green" },
];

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
  const splitter = new ChannelSplitterNode(context, { numberOfOutputs: 2 });
  pan.connect(splitter);
  const meters = [0, 1].map(channel => {
    const meter = new AnalyserNode(context, { fftSize: 2048 });
    splitter.connect(meter, channel);
    return meter;
  });
  const samples = new Float32Array(2048);
  // Transição curta para não dar estalo ao mover o controle.
  const set = (param: AudioParam, value: number) => param.setTargetAtTime(value, context.currentTime, 0.015);
  return {
    context,
    peaks: () => meters.map(meter => {
      meter.getFloatTimeDomainData(samples);
      return 20 * Math.log10(samples.reduce((top, sample) => Math.max(top, Math.abs(sample)), 1e-6));
    }),
    apply: effects => {
      set(bass.gain, effects.bass); set(mid.gain, effects.mid); set(treble.gain, effects.treble);
      set(gain.gain, 10 ** (effects.gain / 20)); set(pan.pan, effects.pan / 100);
    },
  };
}

function Leds({ graph }: { graph: React.RefObject<Graph | null> }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const shown = [-120, -120];
    const draw = () => {
      const peaks = graph.current?.peaks() ?? [-120, -120];
      // Sobe na hora e desce aos poucos, para dar tempo de ver o pico.
      peaks.forEach((peak, channel) => { shown[channel] = Math.max(peak, shown[channel] - 0.7); });
      box.current?.querySelectorAll<HTMLElement>("i").forEach((led, index) => {
        led.toggleAttribute("data-on", shown[index % 2] >= LEDS[Math.floor(index / 2)].from);
      });
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [graph]);

  return (
    <div className="leds" ref={box} aria-hidden="true">
      {LEDS.map(({ label, color }) => <div key={label}><i className={color}/><i className={color}/><span>{label}</span></div>)}
      <strong>Nível<br/>L+R</strong>
    </div>
  );
}

type FaderProps = { label: string; text: string; min: number; max: number; marks: number[]; value: number; disabled?: boolean; main?: boolean; onChange: (value: number) => void };

function Fader({ label, text, min, max, marks, value, disabled, main, onChange }: FaderProps) {
  return (
    <label className={main ? "fader main" : "fader"}>
      <output>{text}</output>
      <span className="slot">
        <span className="scale" aria-hidden="true">
          {marks.map(mark => <span key={mark} style={{ top: `${(max - mark) / (max - min) * 100}%` }}>{Math.abs(mark)}</span>)}
        </span>
        <input type="range" min={min} max={max} value={value} disabled={disabled} aria-valuetext={text}
          onChange={event => onChange(Number(event.target.value))}/>
      </span>
      {label}
    </label>
  );
}

type Props = { src: string; title: string; folder: string; onSkip: (step: 1 | -1) => void; onFail: () => void };

export default function Deck({ src, title, folder, onSkip, onFail }: Props) {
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

  // O som só passa pela mesa depois que ela é aberta ou tem algum ajuste; até lá, toca direto.
  function sync(next: Effects, visible = open) {
    if (!audio.current || !corsWorks.current) return;
    if (!graph.current) {
      if (isFlat(next) && !visible) return;
      graph.current = buildGraph(audio.current);
    }
    graph.current.apply(next);
    if (graph.current.context.state !== "running") graph.current.context.resume().catch(() => {});
  }

  function change(next: Effects) { setEffects(next); sync(next); }

  function toggle() { setOpen(!open); if (!open) sync(effects, true); }

  // Troca a música e dá play no mesmo instante: com a tela bloqueada, o celular
  // pode encerrar o áudio se houver uma pausa entre uma música e outra.
  function skip(step: 1 | -1) {
    const before = audio.current?.getAttribute("src");
    flushSync(() => onSkip(step));
    if (!audio.current) return;
    if (audio.current.getAttribute("src") === before) audio.current.currentTime = 0;
    audio.current.play().catch(() => { /* Falhas de carregamento chegam em onError. */ });
  }

  // Nome da música e botões na tela de bloqueio, na notificação e no fone.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist: folder || "My Music", album: "My Music" });
  }, [title, folder]);

  // Sem lista de dependências: os botões precisam sempre da fila atual.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.setActionHandler("previoustrack", () => skip(-1));
    navigator.mediaSession.setActionHandler("nexttrack", () => skip(1));
  });

  function handleError() {
    if (!plain && !corsWorks.current) { setPlain(true); return; }
    if (plain) setPlain(false);
    onFail();
  }

  return (
    <>
      <button className="secondary" onClick={() => skip(-1)}>Anterior</button>
      <audio key={plain ? "plain" : "effects"} ref={audio} controls autoPlay
        crossOrigin={plain ? undefined : "anonymous"} src={src}
        onLoadedMetadata={() => { if (!plain) corsWorks.current = true; }}
        onPlay={() => sync(effects)}
        onVolumeChange={event => { if (ready) setVolume(event.currentTarget.volume); }}
        onEnded={() => skip(1)} onError={handleError}/>
      <button className="secondary" onClick={() => skip(1)}>Próxima</button>
      <button className="secondary" aria-expanded={open} aria-controls="mixer" onClick={toggle}>Mesa de som</button>

      {open && <section id="mixer" className="mixer" aria-label="Mesa de som">
        <div className="faders">
          {CHANNELS.map(({ key, label, limit }) => (
            <Fader key={key} label={label} text={decibels(effects[key])} min={-limit} max={limit} marks={[12, 6, 0, -6, -12]}
              value={effects[key]} disabled={plain} onChange={value => change({ ...effects, [key]: value })}/>
          ))}
          <Leds graph={graph}/>
          <Fader main label="Volume" text={`${Math.round(volume * 100)}%`} min={0} max={100} marks={[100, 75, 50, 25, 0]}
            value={Math.round(volume * 100)} onChange={value => setVolume(value / 100)}/>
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
