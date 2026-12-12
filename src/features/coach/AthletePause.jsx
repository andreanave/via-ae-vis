import { useState } from "react";
import { Archive, Pause, Play } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import "../../styles/comunicati-1112.css";

const STATES = [
  { key: null, label: "Attivo", icon: Play, text: "Promemoria, solleciti e check-in come sempre." },
  { key: "paused", label: "In pausa", icon: Pause, text: "Per ferie, infortunio o una pausa: niente promemoria né solleciti. Resta nell'elenco." },
  { key: "archived", label: "Archiviato", icon: Archive, text: "Ha smesso per ora: esce dall'elenco e dai comunicati, i suoi dati restano. Lo ritrovi in «Archiviati»." },
];

export const pauseLabel = state => STATES.find(s => s.key === (state || null))?.label || "Attivo";

const since = iso => (iso ? new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long" }) : "");

async function setPause(linkId, state) {
  const patch = { pause_state: state, paused_at: state ? new Date().toISOString() : null };
  const { error } = await supabase.from("care_links").update(patch).eq("id", linkId);
  if (error) throw error;
  return patch;
}

// Fascia in cima alla scheda dell'atleta in pausa o archiviato, con «Riattiva» a un tocco (Nave 11/12).
export function PauseBanner({ link, readOnly, onChanged }) {
  const [busy, setBusy] = useState(false);
  if (!link.pause_state) return null;
  const archived = link.pause_state === "archived";
  const wake = async () => {
    setBusy(true);
    try { onChanged(await setPause(link.id, null)); } catch { /* resta com'è */ }
    setBusy(false);
  };
  return (
    <div className="pause-banner" role="status">
      {archived ? <Archive size={18} aria-hidden="true" /> : <Pause size={18} aria-hidden="true" />}
      <span><strong>{archived ? "Archiviato" : "In pausa"}{link.paused_at ? ` dal ${since(link.paused_at)}` : ""}.</strong> Niente promemoria né solleciti.</span>
      {!readOnly && <button type="button" className="btn sm" onClick={wake} disabled={busy}><Play size={16} aria-hidden="true" />Riattiva</button>}
    </div>
  );
}

// Scelta dello stato: attivo, in pausa, archiviato.
export default function AthletePauseSheet({ link, readOnly, onChanged, onDone }) {
  const [error, setError] = useState("");
  const pick = async key => {
    if (readOnly || (link.pause_state || null) === key) { onDone?.(); return; }
    try { onChanged(await setPause(link.id, key)); onDone?.(); } catch { setError("Non riesco a salvare. Riprova."); }
  };
  return (
    <div className="pause-choices">
      {STATES.map(s => {
        const Icon = s.icon;
        const on = (link.pause_state || null) === s.key;
        return (
          <button key={s.label} type="button" className="pause-choice" aria-pressed={on} disabled={readOnly} onClick={() => pick(s.key)}>
            <Icon size={18} aria-hidden="true" />
            <span><strong>{s.label}</strong><small className="muted">{s.text}</small></span>
          </button>
        );
      })}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
