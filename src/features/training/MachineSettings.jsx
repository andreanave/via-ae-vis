import { useEffect, useRef, useState } from "react";
import { Settings2 } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { saveRow } from "../../lib/saveRow.js";

// Regolazioni del macchinario per atleta ed esercizio (vocale 30/11): restano da una seduta all'altra.
// Copia sul telefono per vederle anche senza rete; se l'invio non riesce, si riprova alla prossima apertura.
export const machineKey = ex => ex.exercise_id || (ex.name || "").trim().toLowerCase();
const LOCAL = (athleteId, key) => `app.machine.${athleteId}.${key}`;
const readLocal = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const writeLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };

export default function MachineSettings({ athleteId, actorId, ex, readOnly }) {
  const key = machineKey(ex);
  const localKey = LOCAL(athleteId, key);
  const [body, setBody] = useState(() => readLocal(localKey)?.body || "");
  const [open, setOpen] = useState(false);
  const [state, setState] = useState("");
  const saved = useRef(body);

  const push = async text => {
    writeLocal(localKey, { body: text, pending: true });
    setState("Salvataggio…");
    try {
      await saveRow(supabase, "machine_settings", { athlete_id: athleteId, exercise_key: key },
        { body: text, exercise_name: ex.name, updated_by: actorId, updated_at: new Date().toISOString() });
      writeLocal(localKey, { body: text, pending: false });
      saved.current = text;
      setState("Salvato");
    } catch {
      setState("Salvato sul telefono, lo invio quando c'è rete");
    }
  };

  useEffect(() => {
    let active = true;
    const local = readLocal(localKey);
    if (local?.pending && !readOnly) { push(local.body); return () => { active = false; }; }
    supabase.from("machine_settings").select("body").eq("athlete_id", athleteId).eq("exercise_key", key).maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        setBody(data.body); saved.current = data.body; writeLocal(localKey, { body: data.body, pending: false });
      });
    return () => { active = false; };
  }, [athleteId, key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (readOnly && !body) return null;
  if (!open && !body) {
    return (
      <button type="button" className="btn link machine-btn" onClick={() => setOpen(true)}>
        <Settings2 size={16} strokeWidth={1.5} aria-hidden="true" />Regolazioni del macchinario
      </button>
    );
  }
  const id = `machine-${ex.id}`;
  return (
    <div className="machine">
      <label htmlFor={id} className="eyebrow"><Settings2 size={14} strokeWidth={1.5} aria-hidden="true" /> Regolazioni del macchinario</label>
      <input id={id} className="input" placeholder="Es. schienale 3, sedile 5, piedi alti" readOnly={readOnly} value={body}
        onChange={e => { setBody(e.target.value); setState(""); }}
        onBlur={() => { if (!readOnly && body !== saved.current) push(body); }} />
      {state && <span className="muted hint" role="status">{state}</span>}
    </div>
  );
}
