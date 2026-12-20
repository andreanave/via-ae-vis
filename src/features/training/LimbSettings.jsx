import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { saveRow } from "../../lib/saveRow.js";
import { restLabel } from "../../lib/programEdit.js";
import { machineKey } from "./MachineSettings.jsx";

// Esercizio unilaterale (Nave 19/12 sera): l'atleta indica l'arto debole e se recupera tra un arto e l'altro.
// Si salva con le regolazioni del macchinario (machine_settings.weak_side / limb_rest), quindi resta da una seduta
// all'altra; copia sul telefono per la palestra senza rete.
const LOCAL = (athleteId, key) => `app.limbs.${athleteId}.${key}`;
const readLocal = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const writeLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };
const SIDES = [["sx", "Sinistro"], ["dx", "Destro"]];
const RESTS = [0, 15, 30, 45, 60];

export default function LimbSettings({ athleteId, actorId, ex, readOnly, onRest }) {
  const key = machineKey(ex);
  const localKey = LOCAL(athleteId, key);
  const [prefs, setPrefs] = useState(() => readLocal(localKey) || { weak_side: null, limb_rest: null });
  const [state, setState] = useState("");

  const push = async next => {
    writeLocal(localKey, { ...next, pending: true });
    try {
      await saveRow(supabase, "machine_settings", { athlete_id: athleteId, exercise_key: key },
        { weak_side: next.weak_side, limb_rest: next.limb_rest, exercise_name: ex.name, updated_by: actorId, updated_at: new Date().toISOString() });
      writeLocal(localKey, { ...next, pending: false });
      setState("");
    } catch {
      setState("Salvato sul telefono, lo invio quando c'è rete");
    }
  };

  useEffect(() => {
    let active = true;
    const local = readLocal(localKey);
    if (local?.pending && !readOnly) { push(local); return () => { active = false; }; }
    supabase.from("machine_settings").select("weak_side, limb_rest").eq("athlete_id", athleteId).eq("exercise_key", key).maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        const next = { weak_side: data.weak_side, limb_rest: data.limb_rest };
        setPrefs(next); writeLocal(localKey, { ...next, pending: false });
      }, () => {});
    return () => { active = false; };
  }, [athleteId, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = patch => { const next = { ...prefs, ...patch }; setPrefs(next); push(next); };
  const weak = SIDES.find(([k]) => k === prefs.weak_side);
  const strong = SIDES.find(([k]) => k && k !== prefs.weak_side);
  const id = `limbs-${ex.id}`;

  return (
    <div className="limb-card" role="group" aria-labelledby={`${id}-t`}>
      <strong id={`${id}-t`}>Unilaterale: prima l'arto debole</strong>
      <span className="limb-hint">
        {weak ? `Parti con il ${weak[1].toLowerCase()}, poi il ${strong[1].toLowerCase()} fa le stesse ripetizioni.` : "Fai prima l'arto debole, poi il forte pareggia le sue ripetizioni."}
        {" "}In ogni serie scrivi le ripetizioni di tutti e due.
      </span>
      <div className="limb-line">
        <span className="limb-label" id={`${id}-side`}>Arto debole</span>
        <div className="seg" role="radiogroup" aria-labelledby={`${id}-side`}>
          {SIDES.map(([k, label]) => (
            <button key={k} type="button" role="radio" className="seg-btn" disabled={readOnly} aria-checked={prefs.weak_side === k} aria-selected={prefs.weak_side === k}
              onClick={() => change({ weak_side: k })}>{label}</button>
          ))}
        </div>
      </div>
      <div className="limb-line">
        <span className="limb-label" id={`${id}-rest`}>Recupero tra i due arti</span>
        <div className="seg" role="radiogroup" aria-labelledby={`${id}-rest`}>
          {RESTS.map(sec => (
            <button key={sec} type="button" role="radio" className="seg-btn num" disabled={readOnly}
              aria-checked={(prefs.limb_rest ?? null) === sec} aria-selected={(prefs.limb_rest ?? null) === sec}
              onClick={() => change({ limb_rest: sec })}>{sec ? `${sec} s` : "No"}</button>
          ))}
        </div>
      </div>
      {!readOnly && prefs.limb_rest > 0 && (
        <button type="button" className="btn ghost sm warmup-timer" onClick={() => onRest(prefs.limb_rest)}>
          <Timer size={16} strokeWidth={1.75} aria-hidden="true" />Debole fatto · recupero {restLabel(prefs.limb_rest)}
        </button>
      )}
      {state && <span className="limb-hint" role="status">{state}</span>}
    </div>
  );
}
