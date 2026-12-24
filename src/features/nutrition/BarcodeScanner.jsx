import { useEffect, useRef, useState } from "react";
import { Flashlight, FlashlightOff, ImageUp, X, ZoomIn } from "lucide-react";
import { cameraAvailable, getDetector, readCodeFromPhoto, readableCode } from "../../lib/barcodeScan.js";

// Inquadra un codice a barre con la fotocamera posteriore. Si chiude da solo alla prima lettura valida.
// Il video resta sul telefono: nessuna immagine viene inviata o salvata.
// Torcia e ingrandimento compaiono solo sui telefoni che li permettono (Nave 23/12: scaffali bui, codici piccoli).
// Si può sempre leggere il codice da una foto; dopo qualche secondo senza lettura (codice rovinato, curvo) si propone
// anche di scriverlo o di aggiungere il prodotto dall'etichetta (onManual).
export default function BarcodeScanner({ onDetected, onClose, onManual }) {
  const video = useRef(null);
  const track = useRef(null);
  const stopRef = useRef(() => {});
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  const [can, setCan] = useState({ torch: false, zoom: null });
  const [torch, setTorch] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [photo, setPhoto] = useState(""); // "" | "reading" | "none"
  const detected = useRef(onDetected);
  detected.current = onDetected;

  useEffect(() => {
    let stream = null;
    let stopped = false;
    let timer = null;
    let slowTimer = null;

    const stop = () => {
      stopped = true;
      clearTimeout(timer); clearTimeout(slowTimer);
      stream?.getTracks().forEach(t => t.stop());
    };
    stopRef.current = stop;

    (async () => {
      if (!cameraAvailable()) { setError("Qui la fotocamera non si può aprire. Scegli una foto del codice oppure scrivilo a mano."); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false,
        });
        if (stopped) { stop(); return; }
        const el = video.current;
        el.srcObject = stream;
        await el.play();
        const t = stream.getVideoTracks()[0];
        track.current = t;
        const caps = t?.getCapabilities?.() || {};
        const max = Number(caps.zoom?.max) || 1;
        setCan({ torch: Boolean(caps.torch), zoom: max >= 1.8 ? Math.min(2, max) : null });
        if (caps.focusMode?.includes?.("continuous")) t.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
        const detector = await getDetector();
        if (stopped) return;
        setReady(true);
        slowTimer = setTimeout(() => !stopped && setSlow(true), 7000);
        const tick = async () => {
          if (stopped) return;
          try {
            if (el.readyState >= 2) {
              const found = await detector.detect(el);
              const hit = found.map(b => readableCode(b.rawValue, b.format)).find(Boolean);
              if (hit && !stopped) {
                navigator.vibrate?.(60);
                stop();
                detected.current(hit);
                return;
              }
            }
          } catch {
            // fotogramma non leggibile: si riprova
          }
          timer = setTimeout(tick, 120);
        };
        tick();
      } catch (err) {
        if (stopped) return;
        setError(err?.name === "NotAllowedError"
          ? "Serve il permesso di usare la fotocamera: si dà dalle impostazioni del browser. Intanto puoi scegliere una foto del codice o scriverlo a mano."
          : "Non riesco ad aprire la fotocamera. Scegli una foto del codice oppure scrivilo a mano.");
      }
    })();
    return stop;
  }, []);

  const apply = async (constraint, done) => {
    try { await track.current?.applyConstraints({ advanced: [constraint] }); done(); } catch { /* il telefono non lo permette adesso */ }
  };
  const onPhoto = async e => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhoto("reading");
    try {
      const code = await readCodeFromPhoto(file);
      if (!code) { setPhoto("none"); return; }
      stopRef.current();
      detected.current(code);
    } catch { setPhoto("none"); }
  };

  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label="Leggi il codice a barre">
      <div className="scanner-head">
        <span>{error ? "Fotocamera non disponibile" : ready ? "Inquadra il codice a barre" : "Apro la fotocamera…"}</span>
        <button className="icon-btn" type="button" onClick={onClose} aria-label="Chiudi">
          <X aria-hidden="true" />
        </button>
      </div>
      {error ? (
        <div className="notice error" role="alert">{error}</div>
      ) : (
        <div className="scanner-view">
          <video ref={video} playsInline muted />
          <div className="scanner-frame" aria-hidden="true" />
        </div>
      )}
      <div className="bs-tools">
        {!error && can.torch && (
          <button type="button" className="btn secondary" aria-pressed={torch} onClick={() => apply({ torch: !torch }, () => setTorch(!torch))}>
            {torch ? <FlashlightOff size={18} strokeWidth={1.75} aria-hidden="true" /> : <Flashlight size={18} strokeWidth={1.75} aria-hidden="true" />}{torch ? "Spegni" : "Luce"}
          </button>
        )}
        {!error && can.zoom && (
          <button type="button" className="btn secondary" aria-pressed={zoomed} onClick={() => apply({ zoom: zoomed ? 1 : can.zoom }, () => setZoomed(!zoomed))}>
            <ZoomIn size={18} strokeWidth={1.75} aria-hidden="true" />{zoomed ? "Normale" : "Ingrandisci"}
          </button>
        )}
        <label className="btn secondary bs-photo">
          <ImageUp size={18} strokeWidth={1.75} aria-hidden="true" />{photo === "reading" ? "Leggo…" : "Da una foto"}
          <input type="file" accept="image/*" onChange={onPhoto} disabled={photo === "reading"} />
        </label>
      </div>
      {photo === "none" && <p className="bs-note" role="status">In questa foto non leggo nessun codice. Provane una più vicina, dritta e a fuoco.</p>}
      {(slow || error) && (
        <div className="scanner-help" role="status">
          {!error && <p>Non riesco a leggerlo. Avvicina il telefono e tieni il codice dritto, oppure:</p>}
          <div className="scanner-help-actions">
            <button type="button" className="btn secondary" onClick={onClose}>Scrivi il codice</button>
            {onManual && <button type="button" className="btn" onClick={onManual}>Aggiungi dall'etichetta</button>}
          </div>
        </div>
      )}
    </div>
  );
}
