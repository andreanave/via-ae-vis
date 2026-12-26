import { useState } from "react";
import { minAge, privacyNotice } from "../../lib/privacyNotice.js";
import "../../styles/autonomi-2512.css";

export const Notice = props => (
  <dl>{privacyNotice(props).map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl>
);

// Informativa e due conferme separate, tutte e due da spuntare a mano: età e dati sulla salute.
export default function ConsentForm({ controllers = [], platform = null, solo = false, busy, onAccept, label }) {
  const [adult, setAdult] = useState(false);
  const [health, setHealth] = useState(false);
  const names = controllers.map(c => c.name).filter(Boolean).join(" e ");
  return (
    <form className="solo-consent" onSubmit={e => { e.preventDefault(); if (adult && health) onAccept({ adult, health }); }}>
      <details className="solo-notice">
        <summary>Come trattiamo i tuoi dati</summary>
        <Notice controllers={controllers} platform={platform} solo={solo} />
      </details>
      <label className="solo-check"><input type="checkbox" className="check" checked={adult} onChange={e => setAdult(e.target.checked)} />
        <span>Ho almeno {minAge(solo)} anni</span></label>
      <label className="solo-check"><input type="checkbox" className="check" checked={health} onChange={e => setHealth(e.target.checked)} />
        <span>Acconsento all'uso dei miei dati sulla salute (peso, sonno, dieta, sensazioni) {solo ? "per far funzionare l'app" : `da parte di ${names || "chi mi segue"}, per seguirmi con l'app`}. {solo ? "Posso ripensarci eliminando l'account." : "Posso ripensarci quando voglio dalle impostazioni."}</span></label>
      <button type="submit" className="btn lg block" disabled={busy || !adult || !health}>{busy ? "Attendi…" : label}</button>
    </form>
  );
}
