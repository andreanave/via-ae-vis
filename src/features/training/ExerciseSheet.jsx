import { useState } from "react";
import { ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import Stepper from "../../ui/Stepper.jsx";
import { APPROACHES, REST_PRESETS, applyRows, exerciseRows, restLabel } from "../../lib/programEdit.js";

const RANGE = /^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/;
// Ripetizioni come minimo e massimo; restano salvate come "6-8" (o "10" se uguali).
const rangeText = (a, b) => (a === "" && b === "" ? "" : b === "" || a === b ? String(a === "" ? b : a) : a === "" ? String(b) : `${a}-${b}`);

// Una riga di serie: serie, ripetizioni (minimo e massimo, o testo libero), RIR e TUT.
function RowFields({ row, k, multi, freeReps, readOnly, onChange }) {
  const m = String(row.reps || "").match(RANGE);
  const lo = m ? Number(m[1]) : "";
  const hi = m ? Number(m[2] || m[1]) : "";
  const tag = multi ? ` riga ${k + 1}` : "";
  const id = `ex-r${k}`;
  return (
    <>
      <li className="ios-row">
        <span className="ios-label">Serie</span>
        <Stepper label={`Serie${tag}`} min={1} max={20} value={row.sets} disabled={readOnly} onChange={v => onChange({ sets: v === "" ? 1 : v })} />
      </li>
      {freeReps ? (
        <li className="ios-row">
          <label className="ios-label" htmlFor={`${id}-reps`}>Ripetizioni</label>
          <input id={`${id}-reps`} className="ios-input" readOnly={readOnly} value={row.reps} onChange={e => onChange({ reps: e.target.value })} />
        </li>
      ) : (
        <>
          <li className="ios-row">
            <span className="ios-label">Ripetizioni minime</span>
            <Stepper label={`Ripetizioni minime${tag}`} min={1} max={100} value={lo} disabled={readOnly} placeholder="—" onChange={v => onChange({ reps: rangeText(v, hi === "" || (v !== "" && v > hi) ? v : hi) })} />
          </li>
          <li className="ios-row">
            <span className="ios-label">Ripetizioni massime</span>
            <Stepper label={`Ripetizioni massime${tag}`} min={1} max={100} value={hi} disabled={readOnly} placeholder="—" onChange={v => onChange({ reps: rangeText(lo === "" || (v !== "" && v < lo) ? v : lo, v) })} />
          </li>
        </>
      )}
      <li className="ios-row">
        <label className="ios-label" htmlFor={`${id}-rir`}>RIR</label>
        <input id={`${id}-rir`} className="ios-input num" placeholder="es. 2 o 1-0" readOnly={readOnly} value={row.rir || ""} onChange={e => onChange({ rir: e.target.value })} />
      </li>
      <li className="ios-row">
        <label className="ios-label" htmlFor={`${id}-tut`}>TUT</label>
        <input id={`${id}-tut`} className="ios-input num" placeholder="es. 3-1-1" readOnly={readOnly} value={row.tempo || ""} onChange={e => onChange({ tempo: e.target.value })} />
      </li>
    </>
  );
}

// Pannello "Modifica esercizio" del creatore di schede: righe raggruppate come nelle Impostazioni di iPhone.
// Le modifiche valgono subito sulla bozza; "Fatto" chiude.
export default function ExerciseSheet({ open, exercise: ex, catalog, readOnly, onChange, onClose, onDuplicate, onDelete, onReplace }) {
  const [detail, setDetail] = useState(false);
  const [freeMode, setFreeMode] = useState(null);
  if (!ex) return null;
  const set = patch => onChange(patch);

  // Più righe di serie per lo stesso esercizio (6/12), ciascuna con serie, ripetizioni, RIR e TUT propri.
  const rows = exerciseRows(ex);
  const multi = rows.length > 1;
  const setRows = next => set(applyRows(ex, next));
  const editRow = (k, patch) => setRows(rows.map((r, j) => (j === k ? { ...r, ...patch } : r)));
  const freeReps = freeMode ?? rows.some(r => r.reps && !RANGE.test(r.reps));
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

        {/* L'approccio per primo, come nel riepilogo della riga e nell'app dell'atleta (Nave 10/12). */}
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

        <h3 className="ios-header">Serie e ripetizioni</h3>
        {rows.map((row, k) => (
          <div key={k} className="ex-row-block">
            {multi && (
              <div className="ex-row-head">
                <span className="ios-sub">Riga {k + 1}</span>
                {!readOnly && (
                  <button type="button" className="btn link danger" onClick={() => setRows(rows.filter((_, j) => j !== k))}>
                    <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Togli la riga {k + 1}
                  </button>
                )}
              </div>
            )}
            <ul className="ios-group">
              <RowFields row={row} k={k} multi={multi} freeReps={freeReps} readOnly={readOnly} onChange={patch => editRow(k, patch)} />
            </ul>
          </div>
        ))}
        {!readOnly && (
          <button type="button" className="pe-add ex-row-add" onClick={() => setRows([...rows, { ...rows.at(-1), sets: 1 }])}>
            <Plus size={18} strokeWidth={2} aria-hidden="true" />Aggiungi una riga di serie
            <small>Per serie con ripetizioni, RIR o TUT diversi</small>
          </button>
        )}
        {!readOnly && (
          <button type="button" className="ios-foot-link" onClick={() => { if (freeReps) setRows(rows.map(r => ({ ...r, reps: RANGE.test(r.reps) ? r.reps : "" }))); setFreeMode(!freeReps); }}>
            {freeReps ? "Usa minimo e massimo" : "Scrivi le ripetizioni a testo libero (es. max, 30s)"}
          </button>
        )}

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
