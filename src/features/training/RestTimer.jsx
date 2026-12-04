import { useEffect, useState } from "react";
import { formatClock, restElapsed, restRemaining } from "../../lib/trainingRotation.js";
import { restOverSignal } from "../../lib/gymSignals.js";

const KEY = "app.training.rest";
export const readRest = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const writeRest = value => { try { value ? localStorage.setItem(KEY, JSON.stringify(value)) : localStorage.removeItem(KEY); } catch { /* */ } };

// Barra del recupero: conta verso un orario di fine salvato, quindi sopravvive a blocco schermo e ricarica.
// Senza recupero prescritto (endsAt assente) conta in avanti da quando la serie è stata confermata.
// next: la serie che viene dopo, con i valori indicativi.
export default function RestTimer({ rest, onChange, next }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!rest) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [rest]);

  const countdown = Boolean(rest?.endsAt);
  const left = countdown ? restRemaining(rest.endsAt, now) : 0;
  const over = countdown && left === 0;
  useEffect(() => {
    if (rest && over && !rest.notified) {
      restOverSignal();
      onChange({ ...rest, notified: true });
    }
  }, [over, rest, onChange]);

  if (!rest) return null;
  const shift = s => onChange({ ...rest, endsAt: Math.max(Date.now(), rest.endsAt + s * 1000), notified: false });
  const clock = countdown ? left : restElapsed(rest.startedAt || now, now);
  const label = over ? "Recupero finito" : countdown ? `Recupero · ${rest.label || ""}` : `Recupero libero · ${rest.label || ""}`;
  return (
    <div role="timer" aria-live={over ? "assertive" : "off"} className={`rest${over ? " over" : ""}`}>
      <div className="rest-time">
        <div className="muted rest-label">{label}</div>
        <div className="num rest-clock">{formatClock(clock)}</div>
      </div>
      {countdown && <button type="button" className="btn ghost num" onClick={() => shift(-15)} aria-label="Togli 15 secondi">−15 s</button>}
      {countdown && <button type="button" className="btn ghost num" onClick={() => shift(15)} aria-label="Aggiungi 15 secondi">+15 s</button>}
      <button type="button" className="btn ghost" onClick={() => onChange(null)}>{over ? "Chiudi" : "Salta"}</button>
      {countdown && rest.total > 0 && (
        <div className="rest-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.round((1 - left / rest.total) * 100))}%` }} /></div>
      )}
      {next && <div className="rest-next"><span className="eyebrow">Dopo</span> {next}</div>}
    </div>
  );
}
