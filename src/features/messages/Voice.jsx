import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { aiReadReason, transcribeVoice } from "../../lib/aiRead.js";
import "../../styles/ia-chiedi-2112.css";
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

// Lettore del vocale nella bolla: tasto play/pausa, barra di avanzamento, durata.
// Il file si scarica solo al primo ascolto (link firmato, bucket privato).
// Trascrizioni già fatte: restano solo finché l'app è aperta, mai salvate sul telefono o nel database.
const transcripts = new Map();

// «Trascrivi» sotto un vocale (Nave 21/12). subject = atleta della conversazione, che deve aver dato il consenso.
function Transcript({ path, localUrl, subject }) {
  const [state, setState] = useState(() => (transcripts.has(path) ? { text: transcripts.get(path) } : {}));
  const run = async e => {
    e.stopPropagation();
    setState({ busy: true });
    try {
      let url = localUrl;
      if (!url) {
        const { data, error } = await supabase.storage.from(VOICE_BUCKET).createSignedUrl(path, 300);
        if (error || !data?.signedUrl) { setState({ note: "Vocale non disponibile." }); return; }
        url = data.signedUrl;
      }
      const res = await fetch(url);
      if (!res.ok) { setState({ note: "Vocale non disponibile." }); return; }
      const out = await transcribeVoice(await res.blob(), subject);
      if (out.error) { setState({ note: out.message || aiReadReason(out.reason) }); return; }
      transcripts.set(path, out.text);
      setState({ text: out.text });
    } catch { setState({ note: "Non riesco a scaricare il vocale. Riprova." }); }
  };
  if (state.text) return <span className="voice-text">{state.text}</span>;
  return (
    <>
      <button type="button" className="voice-ai" disabled={state.busy} onClick={run}>{state.busy ? "Trascrivo…" : "Trascrivi"}</button>
      {state.note && <small className="voice-text" role="status">{state.note}</small>}
    </>
  );
}

export function VoicePlayer({ path, localUrl, seconds, mine, subject = null }) {
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [state, setState] = useState(""); // "" | loading | error

  const toggle = async e => {
    e.stopPropagation();
    const el = audio.current;
    if (!el) return;
    if (playing) { el.pause(); return; }
    if (!el.src) {
      if (localUrl) el.src = localUrl;
      else {
        setState("loading");
        const { data, error } = await supabase.storage.from(VOICE_BUCKET).createSignedUrl(path, 3600);
        if (error || !data?.signedUrl) { setState("error"); return; }
        el.src = data.signedUrl;
      }
    }
    try { await el.play(); setState(""); } catch { setState("error"); }
  };

  const total = seconds || audio.current?.duration || 0;
  const pct = total ? Math.min(100, (pos / total) * 100) : 0;
  return (
    <>
    <span className={`voice${mine ? " mine" : ""}`}>
      <button type="button" className="voice-play" onClick={toggle} aria-label={playing ? "Metti in pausa il vocale" : `Ascolta il vocale di ${clock(seconds)}`}>
        {playing ? <Pause size={20} strokeWidth={2} fill="currentColor" aria-hidden="true" /> : <Play size={20} strokeWidth={2} fill="currentColor" aria-hidden="true" />}
      </button>
      <span className="voice-track" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
      <span className="voice-time num">{state === "loading" ? "…" : state === "error" ? "Non disponibile" : clock(playing || pos ? pos : seconds)}</span>
      <audio ref={audio} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setPos(0); }} onTimeUpdate={e => setPos(e.currentTarget.currentTime)} />
    </span>
    {!mine && subject && <Transcript path={path} localUrl={localUrl} subject={subject} />}
    </>
  );
}
