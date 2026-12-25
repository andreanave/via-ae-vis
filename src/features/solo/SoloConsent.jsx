import { useState } from "react";
import { NOTICE } from "../../lib/soloConsent.js";

// Informativa e due conferme separate, tutte e due da spuntare a mano: età e dati sulla salute.
export default function SoloConsent({ busy, onAccept, label }) {
  const [adult, setAdult] = useState(false);
  const [health, setHealth] = useState(false);
  return (
    <form className="solo-consent" onSubmit={e => { e.preventDefault(); if (adult && health) onAccept({ adult, health }); }}>
      <details className="solo-notice">
        <summary>Come trattiamo i tuoi dati</summary>
        <SoloNotice />
      </details>
      <label className="solo-check"><input type="checkbox" className="check" checked={adult} onChange={e => setAdult(e.target.checked)} />
        <span>Ho almeno 18 anni</span></label>
      <label className="solo-check"><input type="checkbox" className="check" checked={health} onChange={e => setHealth(e.target.checked)} />
        <span>Acconsento all'uso dei miei dati sulla salute (peso, sonno, dieta, sensazioni) per far funzionare l'app. Posso ripensarci eliminando l'account.</span></label>
      <button type="submit" className="btn lg block" disabled={busy || !adult || !health}>{busy ? "Attendi…" : label}</button>
    </form>
  );
}

export const SoloNotice = () => (
  <dl>{NOTICE.map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl>
);
