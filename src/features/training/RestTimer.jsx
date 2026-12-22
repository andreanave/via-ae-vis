import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, ChevronDown, ChevronUp, Play, Settings2, Timer, X } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { formatClock, restElapsed, restRemaining } from "../../lib/trainingRotation.js";
import { REST_TAG, closeNotifications, notificationPermission, readSoundPrefs, restOverSignal, restProgressNotice, showLocalNotification } from "../../lib/gymSignals.js";
import TimerSettings from "./TimerSettings.jsx";
import { cancelRestPush, isIos, scheduleRestPush } from "../../lib/push.js";

const KEY = "app.training.rest";
const MIN_KEY = "app.training.rest-min";
export const readRest = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const writeRest = value => { try { value ? localStorage.setItem(KEY, JSON.stringify(value)) : localStorage.removeItem(KEY); } catch { /* */ } };

// Timer del recupero sempre in sovrapposizione sulla seduta: grande in alto, oppure ridotto a pillola.
// Conta verso un orario di fine salvato, quindi sopravvive a blocco schermo e ricarica.
// Senza recupero prescritto (endsAt assente) conta in avanti da quando la serie è stata confermata.
// next: la serie che viene dopo, con i valori indicativi; nextParts: lo stesso testo diviso in nome e valori, per la scheda.
export default function RestTimer({ rest, onChange, next, nextParts = [next] }) {
  const [now, setNow] = useState(Date.now());
  const [mini, setMini] = useState(() => localStorage.getItem(MIN_KEY) === "1");
  const [settings, setSettings] = useState(false);
  useEffect(() => {
    if (!rest) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    // Tornando in primo piano dopo la fine, il segnale parte subito.
    const onVisible = () => setNow(Date.now());
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVisible); };
  }, [rest]);

  const countdown = Boolean(rest?.endsAt);
  const left = countdown ? restRemaining(rest.endsAt, now) : 0;
  const over = countdown && left === 0;
  useEffect(() => {
    if (rest && over && !rest.notified) {
      restOverSignal(next, readSoundPrefs());
      onChange({ ...rest, notified: true });
    }
  }, [over, rest, onChange, next]);
  // Con le notifiche push attive, la fine del recupero la manda anche il server: arriva con il telefono bloccato
  // (e su Apple Watch). Si riprogramma a ogni +15/-15 e si annulla con "Salta" o quando suona nell'app.
  const endsAt = rest?.endsAt;
  const pending = Boolean(endsAt && !rest?.notified && endsAt > Date.now());
  useEffect(() => {
    if (pending) scheduleRestPush(endsAt, next ? `Tocca a te: ${next}` : "", location.hash.slice(1));
    else cancelRestPush();
  }, [pending, endsAt]); // eslint-disable-line react-hooks/exhaustive-deps
  // Recupero in corso anche fuori dall'app: quando la seduta va in secondo piano (altra app, schermo bloccato)
  // compare una notifica silenziosa con il tempo che manca e l'orario di fine; tornando nell'app sparisce.
  useEffect(() => {
    if (!pending) return undefined;
    let tick = null;
    const show = () => {
      if (Date.now() >= endsAt) { clearInterval(tick); return; }
      const { title, body } = restProgressNotice(endsAt, next);
      showLocalNotification(title, { body, tag: REST_TAG, silent: true, renotify: false, url: location.hash });
    };
    const onVisibility = () => {
      clearInterval(tick); tick = null;
      if (document.visibilityState === "hidden") {
        const prefs = readSoundPrefs();
        if (!prefs.notify || notificationPermission() !== "granted") return;
        show();
        // Su iPhone la pagina è sospesa subito: niente aggiornamenti (eviterebbe solo notifiche doppie al ritorno).
        if (!isIos()) tick = setInterval(show, 5000);
      } else closeNotifications(REST_TAG);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { clearInterval(tick); document.removeEventListener("visibilitychange", onVisibility); };
  }, [pending, endsAt]); // eslint-disable-line react-hooks/exhaustive-deps
  // Timer chiuso con "Salta" o "Via": via anche la sua notifica.
  const active = Boolean(rest);
  useEffect(() => { if (!active) closeNotifications(REST_TAG); }, [active]);
  const toggleMini = () => setMini(v => { const n = !v; try { localStorage.setItem(MIN_KEY, n ? "1" : "0"); } catch { /* */ } return n; });

  if (!rest) return settings ? <TimerSettings open onClose={() => setSettings(false)} /> : null;
  const shift = s => onChange({ ...rest, endsAt: Math.max(Date.now(), rest.endsAt + s * 1000), notified: false });
  // Finito il conto (Nave 19/12): il timer si rimette sull'ultimo tempo e un tocco lo fa ripartire,
  // senza tornare all'icona del timer (serve anche nel riscaldamento, quando non si segna nessuna serie).
  const again = () => { const t = Date.now(); onChange({ ...rest, endsAt: t + rest.total * 1000, startedAt: t, notified: false }); };
  const canAgain = over && rest.total > 0;
  const clock = canAgain ? rest.total : countdown ? left : restElapsed(rest.startedAt || now, now);
  const progress = countdown && rest.total > 0 ? Math.min(1, 1 - left / rest.total) : 0;
  const label = rest.free ? (over ? "Tempo finito" : rest.label) : over ? "Recupero finito" : countdown ? "Recupero" : "Recupero libero";
  const progressShown = canAgain ? 0 : progress;

  const ring = size => (
    <span className="rt-ring" style={{ "--p": `${Math.round(progressShown * 360)}deg`, width: size, height: size }} aria-hidden="true" />
  );

  // Ridotto (Nave 7/12): pillola in alto, poco invadente, con le scorciatoie a portata di pollice.
  const overlay = mini ? (
    <div className={`rt-mini${over ? " over" : ""}`} role="timer" aria-live={over ? "assertive" : "off"}>
      <button type="button" className="rt-pill" onClick={canAgain ? again : toggleMini} aria-label={canAgain ? `${label}: tocca per ripartire da ${formatClock(clock)}` : `${label} ${formatClock(clock)}: tocca per ingrandire`}>
        {ring(22)}
        <span className="num">{formatClock(clock)}</span>
        {over ? <Play size={14} strokeWidth={2.5} aria-hidden="true" /> : <ChevronDown size={14} strokeWidth={2.5} aria-hidden="true" />}
      </button>
      {countdown && !over && <button type="button" className="rt-mini-btn num" onClick={() => shift(-15)} aria-label="Togli 15 secondi">−15 s</button>}
      {countdown && !canAgain && <button type="button" className="rt-mini-btn num" onClick={() => shift(15)} aria-label="Aggiungi 15 secondi">+15 s</button>}
      <button type="button" className="rt-mini-btn" onClick={() => onChange(null)} aria-label={over ? "Chiudi il timer" : "Salta il recupero"}><X size={16} strokeWidth={2.25} aria-hidden="true" /></button>
    </div>
  ) : (
    <div role="timer" aria-live={over ? "assertive" : "off"} className={`rt-card${over ? " over" : ""}`}>
      <div className="rt-top">
        <span className="rt-label">{label}{rest.label && !rest.free ? ` · ${rest.label}` : ""}</span>
        <button type="button" className="rt-icon" onClick={() => setSettings(true)} aria-label="Suono e notifiche del timer"><Settings2 size={18} strokeWidth={2} /></button>
        <button type="button" className="rt-icon" onClick={toggleMini} aria-label="Riduci il timer"><ChevronUp size={18} strokeWidth={2} /></button>
      </div>
      <div className="rt-main">
        {canAgain ? (
          <button type="button" className="rt-dial rt-again" onClick={again} aria-label={`Fai ripartire il timer da ${formatClock(clock)}`}>
            {ring(108)}
            <span className="num rt-clock">{formatClock(clock)}</span>
            <span className="rt-again-tag"><Play size={12} strokeWidth={2.5} aria-hidden="true" />Riparti</span>
          </button>
        ) : (
          <div className="rt-dial">
            {ring(108)}
            <span className="num rt-clock">{formatClock(clock)}</span>
          </div>
        )}
        <div className="rt-side">
          {next && <p className="rt-next"><span>{over ? "Tocca a te" : "Dopo"}</span><b>{nextParts[0]}</b>{nextParts[1] && <em className="num">{nextParts[1]}</em>}</p>}
          <div className="rt-actions">
            {countdown && !over && <button type="button" className="rt-btn num" onClick={() => shift(-15)} aria-label="Togli 15 secondi">−15 s</button>}
            {countdown && !canAgain && <button type="button" className="rt-btn num" onClick={() => shift(15)} aria-label="Aggiungi 15 secondi">+15 s</button>}
            {canAgain && <button type="button" className="rt-btn num" onClick={again}><Play size={14} strokeWidth={2.5} aria-hidden="true" />{formatClock(rest.total)}</button>}
            <button type="button" className="rt-btn strong" onClick={() => onChange(null)}>{over ? "Via" : "Salta"}</button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {createPortal(<div className="rt-layer">{overlay}</div>, document.body)}
      <TimerSettings open={settings} onClose={() => setSettings(false)} />
    </>
  );
}

export function TimerSettingsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="icon-btn" onClick={() => setOpen(true)} aria-label="Suono e notifiche del timer"><Bell size={20} strokeWidth={1.75} aria-hidden="true" /></button>
      <TimerSettings open={open} onClose={() => setOpen(false)} />
    </>
  );
}

// Timer libero (Nave 6/12): dall'icona in alto nella seduta si fa partire quando si vuole, con il tempo che si vuole,
// oppure come cronometro. Usa lo stesso timer del recupero, quindi suona, vibra e manda la notifica allo stesso modo.
const PRESETS = [30, 45, 60, 90, 120, 150, 180, 240, 300];
const LAST_KEY = "app.training.free-timer";
const clockOf = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export function FreeTimerButton({ onStart, running }) {
  const [open, setOpen] = useState(false);
  const [secs, setSecs] = useState(() => Number(localStorage.getItem(LAST_KEY)) || 90);
  const start = s => {
    const now = Date.now();
    if (s) { try { localStorage.setItem(LAST_KEY, String(s)); } catch { /* */ } }
    onStart(s ? { endsAt: now + s * 1000, startedAt: now, label: "Timer", total: s, free: true } : { startedAt: now, label: "Cronometro", free: true });
    setOpen(false);
  };
  const step = d => setSecs(v => Math.min(3600, Math.max(5, v + d)));
  return (
    <>
      <button type="button" className={`icon-btn${running ? " on" : ""}`} onClick={() => setOpen(true)} aria-label="Timer: fai partire un conto alla rovescia"><Timer size={20} strokeWidth={1.75} aria-hidden="true" /></button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Timer">
        <div className="stack free-timer">
          {running && <p className="notice" style={{ margin: 0 }}>C'è già un timer in corso: se ne fai partire uno nuovo, prende il suo posto.</p>}
          <div className="ft-presets" role="group" aria-label="Tempi pronti">
            {PRESETS.map(s => <button key={s} type="button" className="ft-preset num" onClick={() => start(s)}>{s < 60 ? `${s} s` : clockOf(s)}</button>)}
          </div>
          <div className="ft-custom" role="group" aria-label="Tempo a scelta">
            <button type="button" className="rt-btn num" onClick={() => step(-15)} aria-label="Togli 15 secondi">−15 s</button>
            <span className="num ft-clock" aria-live="polite">{clockOf(secs)}</span>
            <button type="button" className="rt-btn num" onClick={() => step(15)} aria-label="Aggiungi 15 secondi">+15 s</button>
          </div>
          <div className="ft-fine" role="group" aria-label="Minuti">
            {[-60, 60, 300].map(d => <button key={d} type="button" className="btn ghost sm num" onClick={() => step(d)}>{d > 0 ? "+" : "−"}{Math.abs(d) / 60} min</button>)}
          </div>
          <button type="button" className="btn lg" onClick={() => start(secs)}><Play size={18} strokeWidth={2} aria-hidden="true" />Avvia {clockOf(secs)}</button>
          <button type="button" className="btn secondary" onClick={() => start(0)}>Cronometro (conta in avanti)</button>
        </div>
      </Sheet>
    </>
  );
}
