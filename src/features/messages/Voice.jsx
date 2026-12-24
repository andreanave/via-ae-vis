import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { VOICE_BUCKET, VOICE_MAX_SECONDS, clock, pickMime } from "../../lib/voice.js";

// Registratore: start() chiede il microfono, stop() restituisce { blob, ms, mime }, cancel() butta via tutto.
export function useVoiceRecorder() {
  const [state, setState] = useState("idle"); // idle | recording
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef(null);
  const tick = useRef(null);

  const cleanup = () => {
    clearInterval(tick.current);
    rec.current?.stream.getTracks().forEach(t => t.stop());
    rec.current = null;
    setState("idle"); setElapsed(0);
  };
  useEffect(() => cleanup, []); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = pickMime();
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
    const began = Date.now();
    rec.current = { stream, recorder, chunks, began, mime: recorder.mimeType || mime || "audio/mp4" };
    recorder.start(1000);
    setState("recording"); setElapsed(0);
    tick.current = setInterval(() => {
      const s = (Date.now() - began) / 1000;
      setElapsed(s);
      // Oltre il limite si ferma da solo; il vocale resta pronto da inviare.
      if (s >= VOICE_MAX_SECONDS && rec.current?.recorder.state === "recording") rec.current.recorder.pause?.();
    }, 250);
  };

  const stop = () => new Promise(resolve => {
    const r = rec.current;
    if (!r) { resolve(null); return; }
    const ms = Math.min(Date.now() - r.began, VOICE_MAX_SECONDS * 1000);
    r.recorder.onstop = () => {
      const blob = new Blob(r.chunks, { type: r.mime });
      cleanup();
      resolve(blob.size ? { blob, ms, mime: r.mime } : null);
    };
    if (r.recorder.state !== "inactive") r.recorder.stop(); else r.recorder.onstop();
  });

  const cancel = () => {
    const r = rec.current;
    if (r && r.recorder.state !== "inactive") { r.recorder.onstop = null; r.recorder.stop(); }
    cleanup();
  };

  return { state, elapsed, start, stop, cancel, limitReached: elapsed >= VOICE_MAX_SECONDS };
}

// Lettore del vocale: play/pausa, barra su cui ci si sposta, durata e velocità (1×, 1,5×, 2×).
// Il file si scarica solo al primo ascolto (link firmato, bucket privato). Parte un vocale alla volta.
const RATES = [1, 1.5, 2];
export function VoicePlayer({ path, localUrl, seconds }) {
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [rate, setRate] = useState(1);
  const [state, setState] = useState(""); // "" | loading | error

  const prepare = async () => {
    const el = audio.current;
    if (!el) return false;
    if (el.src) return true;
    if (localUrl) { el.src = localUrl; return true; }
    setState("loading");
    const { data, error } = await supabase.storage.from(VOICE_BUCKET).createSignedUrl(path, 3600);
    if (error || !data?.signedUrl) { setState("error"); return false; }
    el.src = data.signedUrl;
    return true;
  };
  const toggle = async () => {
    const el = audio.current;
    if (playing) { el.pause(); return; }
    if (!await prepare()) return;
    document.querySelectorAll("audio[data-voice]").forEach(a => { if (a !== el) a.pause(); });
    el.playbackRate = rate;
    try { await el.play(); setState(""); } catch { el.removeAttribute("src"); setState("error"); }
  };
  const seek = async v => {
    setPos(v);
    if (!await prepare()) return;
    setState("");
    audio.current.currentTime = v;
  };
  const faster = () => { const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length]; setRate(next); if (audio.current) audio.current.playbackRate = next; };

  const total = seconds || 0;
  return (
    <span className="voice" onClick={e => e.stopPropagation()}>
      <button type="button" className="voice-play" onClick={toggle} aria-label={playing ? "Metti in pausa il vocale" : `Ascolta il vocale di ${clock(seconds)}`}>
        {playing ? <Pause size={20} strokeWidth={2} fill="currentColor" aria-hidden="true" /> : <Play size={20} strokeWidth={2} fill="currentColor" aria-hidden="true" />}
      </button>
      <input type="range" className="voice-seek" min="0" max={total || 1} step="0.1" value={Math.min(pos, total || 1)} aria-label="Punto del vocale" aria-valuetext={`${clock(pos)} di ${clock(total)}`}
        style={{ "--p": `${total ? Math.min(100, (pos / total) * 100) : 0}%` }} onChange={e => seek(Number(e.target.value))} />
      <span className="voice-time num">{state === "loading" ? "…" : state === "error" ? "Non disponibile" : clock(playing || pos ? pos : seconds)}</span>
      {(playing || rate !== 1) && <button type="button" className="voice-rate num" onClick={faster} aria-label={`Velocità ${String(rate).replace(".", ",")}`}>{String(rate).replace(".", ",")}×</button>}
      <audio ref={audio} data-voice="" preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setPos(0); }} onTimeUpdate={e => setPos(e.currentTarget.currentTime)} />
    </span>
  );
}
