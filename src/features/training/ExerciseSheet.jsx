import { useState } from "react";
import { ChevronRight, Copy, Trash2 } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import Stepper from "../../ui/Stepper.jsx";
import { APPROACHES, REST_PRESETS, restLabel } from "../../lib/programEdit.js";

// Pannello "Modifica esercizio" del creatore di schede: righe raggruppate come nelle Impostazioni di iPhone.
// Le modifiche valgono subito sulla bozza; "Fatto" chiude.
export default function ExerciseSheet({ open, exercise: ex, catalog, readOnly, onChange, onClose, onDuplicate, onDelete, onReplace }) {
  const [detail, setDetail] = useState(false);
  const [freeMode, setFreeMode] = useState(null);
  if (!ex) return null;
  const set = patch => onChange(patch);

  // Ripetizioni come minimo e massimo; restano salvate come "6-8" (o "10" se uguali). Testo libero se non numerico.
  const m = String(ex.reps || "").match(/^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/);
  const freeReps = freeMode ?? Boolean(ex.reps && !m);
  const lo = m ? Number(m[1]) : "";
  const hi = m ? Number(m[2] || m[1]) : "";
  const setRange = (a, b) => set({ reps: a === "" && b === "" ? "" : b === "" || a === b ? String(a === "" ? b : a) : a === "" ? String(b) : `${a}-${b}` });
  const libVideo = ex.exercise_id && catalog.find(c => c.id === ex.exercise_id)?.video_url;
  const sets = Number(ex.sets) || 1;
  const details = Array.from({ length: sets }, (_, i) => ex.set_details?.[i] || {});
  const setDetailField = (i, field, value) => {
    const next = Array.from({ length: sets }, (_, k) => ({ ...(ex.set_details?.[k] || {}) }));
    next[i][field] = value;
    set({ set_details: next });
  };
  const customDetails = details.some(d => Object.values(d).some(Boolean));

  return (
    <Sheet open={open} onClose={onClose} title="Modifica esercizio" wide>
      <div className="ios-form">
        <ul className="ios-group">
          <li>
            <button type="button" className="ios-row" disabled={readOnly} onClick={onReplace}>
              <span className="ios-label strong">{ex.name || "Scegli l'esercizio"}{ex.group_label && <small>Gruppo {ex.group_label}</small>}</span>
              <span className="ios-value">Cambia</span>
              <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
            </button>
          </li>
          <li className="ios-row">
            <label className="ios-label" htmlFor="ex-bw">Corpo libero</label>
            <input id="ex-bw" type="checkbox" role="switch" className="ios-switch" disabled={readOnly} checked={Boolean(ex.bodyweight)}
              onChange={e => set({ bodyweight: e.target.checked, load: e.target.checked && !ex.load ? "Corpo libero" : ex.load })} />
          </li>
        </ul>

        <h3 className="ios-header">Serie e ripetizioni</h3>
        <ul className="ios-group">
          <li className="ios-row">
            <span className="ios-label">Serie</span>
            <Stepper label="Serie" min={1} max={20} value={ex.sets} disabled={readOnly} onChange={v => set({ sets: v === "" ? 1 : v })} />
          </li>
          {freeReps ? (
            <li className="ios-row">
              <label className="ios-label" htmlFor="ex-reps">Ripetizioni</label>
              <input id="ex-reps" className="ios-input" readOnly={readOnly} value={ex.reps} onChange={e => set({ reps: e.target.value })} />
            </li>
          ) : (
            <>
              <li className="ios-row">
                <span className="ios-label">Ripetizioni minime</span>
                <Stepper label="Ripetizioni minime" min={1} max={100} value={lo} disabled={readOnly} placeholder="—" onChange={v => setRange(v, hi === "" || (v !== "" && v > hi) ? v : hi)} />
              </li>
              <li className="ios-row">
                <span className="ios-label">Ripetizioni massime</span>
                <Stepper label="Ripetizioni massime" min={1} max={100} value={hi} disabled={readOnly} placeholder="—" onChange={v => setRange(lo === "" || (v !== "" && v < lo) ? v : lo, v)} />
              </li>
            </>
          )}
          <li className="ios-row">
            <label className="ios-label" htmlFor="ex-rir">RIR</label>
            <input id="ex-rir" className="ios-input num" placeholder="es. 2 o 1-0" readOnly={readOnly} value={ex.rir || ""} onChange={e => set({ rir: e.target.value })} />
          </li>
          <li className="ios-row">
            <label className="ios-label" htmlFor="ex-tut">TUT</label>
            <input id="ex-tut" className="ios-input num" placeholder="es. 3-1-1" readOnly={readOnly} value={ex.tempo || ""} onChange={e => set({ tempo: e.target.value })} />
          </li>
        </ul>
        {!readOnly && (
          <button type="button" className="ios-foot-link" onClick={() => { if (freeReps) set({ reps: m ? ex.reps : "" }); setFreeMode(!freeReps); }}>
            {freeReps ? "Usa minimo e massimo" : "Scrivi le ripetizioni a testo libero (es. max, 30s)"}
          </button>
        )}

        <h3 className="ios-header">Approccio</h3>
        <div className="ios-chips" role="group" aria-label="Approccio">
          {APPROACHES.map(a => (
            <button key={a} type="button" className="chip" aria-pressed={ex.load === a} disabled={readOnly} onClick={() => set({ load: ex.load === a ? "" : a })}>{a}</button>
          ))}
        </div>
        <ul className="ios-group">
          <li className="ios-row">
            <label className="ios-label" htmlFor="ex-load">Altro</label>
            <input id="ex-load" className="ios-input" placeholder="Scrivi un approccio" readOnly={readOnly}
              value={APPROACHES.includes(ex.load) ? "" : ex.load || ""} onChange={e => set({ load: e.target.value })} />
          </li>
        </ul>

        <h3 className="ios-header">Recupero{ex.rest_seconds !== "" && ex.rest_seconds != null ? ` · ${restLabel(ex.rest_seconds)}` : ""}</h3>
        <div className="ios-chips" role="group" aria-label="Recupero">
          {REST_PRESETS.map(s => (
            <button key={s} type="button" className="chip num" aria-pressed={Number(ex.rest_seconds) === s} disabled={readOnly} onClick={() => set({ rest_seconds: s })}>{restLabel(s)}</button>
          ))}
        </div>
        <ul className="ios-group">
          <li className="ios-row">
            <span className="ios-label">Secondi</span>
            <Stepper label="Recupero in secondi" min={0} max={1800} step={15} value={ex.rest_seconds ?? ""} disabled={readOnly} onChange={v => set({ rest_seconds: v })} />
          </li>
          <li className="ios-row">
            <span className="ios-label">Riscaldamento<small>Serie calcolate dal carico di lavoro</small></span>
            <Stepper label="Serie di riscaldamento" min={0} max={5} value={ex.warmup_sets ?? 0} disabled={readOnly || ex.bodyweight} onChange={v => set({ warmup_sets: v === "" ? 0 : v })} />
          </li>
        </ul>

        <h3 className="ios-header">Serie per serie</h3>
        <ul className="ios-group">
          <li>
            <button type="button" className="ios-row" aria-expanded={detail} onClick={() => setDetail(d => !d)}>
              <span className="ios-label">{detail ? "Nascondi" : "Imposta ogni serie"}<small>Lascia vuoto per usare i valori generali</small></span>
              <span className="ios-value">{customDetails ? "Impostate" : ""}</span>
              <ChevronRight size={18} strokeWidth={1.75} className={`ios-chevron${detail ? " down" : ""}`} aria-hidden="true" />
            </button>
          </li>
          {detail && details.map((d, i) => (
            <li key={i} className="ios-row set-detail-row">
              <span className="set-n num">{i + 1}</span>
              <input className="ios-cell num" aria-label={`Ripetizioni serie ${i + 1}`} placeholder={ex.reps || "Rip."} readOnly={readOnly} value={d.reps || ""} onChange={e => setDetailField(i, "reps", e.target.value)} />
              <input className="ios-cell" aria-label={`Carico serie ${i + 1}`} placeholder={ex.load || "Carico"} readOnly={readOnly} value={d.load || ""} onChange={e => setDetailField(i, "load", e.target.value)} />
              <input className="ios-cell num" aria-label={`RIR serie ${i + 1}`} placeholder={ex.rir || "RIR"} readOnly={readOnly} value={d.rir || ""} onChange={e => setDetailField(i, "rir", e.target.value)} />
              <input className="ios-cell grow" aria-label={`Nota serie ${i + 1}`} placeholder="Nota" readOnly={readOnly} value={d.note || ""} onChange={e => setDetailField(i, "note", e.target.value)} />
            </li>
          ))}
        </ul>

        <h3 className="ios-header">Indicazioni per l'atleta</h3>
        <ul className="ios-group">
          <li className="ios-row stacked">
            <label className="ios-label" htmlFor="ex-notes">Note</label>
            <textarea id="ex-notes" className="ios-area" rows={2} placeholder="Tecnica, varianti…" readOnly={readOnly} value={ex.notes || ""} onChange={e => set({ notes: e.target.value })} />
          </li>
          <li className="ios-row">
            <label className="ios-label" htmlFor="ex-film">Da filmare</label>
            <input id="ex-film" className="ios-input" placeholder="es. ultima serie di lato" readOnly={readOnly} value={ex.film || ""} onChange={e => set({ film: e.target.value })} />
          </li>
          <li className="ios-row">
            <label className="ios-label" htmlFor="ex-video">Video</label>
            <input id="ex-video" className="ios-input" inputMode="url" placeholder={libVideo ? "Dalla libreria" : "https://"} readOnly={readOnly}
              value={ex.video_url || ""} onChange={e => set({ video_url: e.target.value })} />
          </li>
        </ul>

        {!readOnly && (
          <ul className="ios-group">
            <li><button type="button" className="ios-row" onClick={onDuplicate}><span className="ios-label">Duplica esercizio</span><Copy size={18} strokeWidth={1.75} aria-hidden="true" /></button></li>
            <li><button type="button" className="ios-row danger" onClick={onDelete}><span className="ios-label">Elimina esercizio</span><Trash2 size={18} strokeWidth={1.75} aria-hidden="true" /></button></li>
          </ul>
        )}
        <button type="button" className="btn block" onClick={onClose}>Fatto</button>
      </div>
    </Sheet>
  );
}
