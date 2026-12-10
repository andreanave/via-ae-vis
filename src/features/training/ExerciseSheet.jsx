import { useState } from "react";
import { rmMethod } from "../../lib/progression.js";
import { ChevronDown, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import Stepper from "../../ui/Stepper.jsx";
import { APPROACHES, REST_PRESETS, applyRows, exerciseRows, restLabel } from "../../lib/programEdit.js";

const RANGE = /^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/;
// Ripetizioni come minimo e massimo; restano salvate come "6-8" (o "10" se uguali).
const rangeText = (a, b) => (a === "" && b === "" ? "" : b === "" || a === b ? String(a === "" ? b : a) : a === "" ? String(b) : `${a}-${b}`);

// Campo numerico compatto per minimo e massimo delle ripetizioni, sulla stessa riga ("6 – 8").
function RepBox({ id, label, value, readOnly, onChange }) {
  return (
    <input id={id} className="ios-cell num rep-box" inputMode="numeric" aria-label={label} placeholder="—" readOnly={readOnly}
      value={value} onFocus={e => e.target.select()} onChange={e => { const v = e.target.value.replace(/[^\d]/g, "").slice(0, 3); onChange(v === "" ? "" : Number(v)); }} />
  );
}

// Una riga di serie (10/12, più snella): serie, ripetizioni da–a sulla stessa riga, RIR e TUT affiancati,
// poi carico indicativo e nota della riga. Prende il posto di "Imposta ogni serie", che ripeteva gli stessi campi.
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
        <li className="ios-row">
          <span className="ios-label">Ripetizioni<small>Da – a, uguali per un numero fisso</small></span>
          <span className="rep-range">
            <RepBox id={`${id}-lo`} label={`Ripetizioni minime${tag}`} value={lo} readOnly={readOnly}
              onChange={v => onChange({ reps: rangeText(v, hi === "" || (v !== "" && v > hi) ? v : hi) })} />
            <span aria-hidden="true">–</span>
            <RepBox id={`${id}-hi`} label={`Ripetizioni massime${tag}`} value={hi} readOnly={readOnly}
              onChange={v => onChange({ reps: rangeText(lo === "" || (v !== "" && v < lo) ? v : lo, v) })} />
          </span>
        </li>
      )}
      <li className="ios-row pair-row">
        <label className="pair">
          <span className="ios-label">RIR</span>
          <input className="ios-cell num" placeholder="2 o 1-0" readOnly={readOnly} aria-label={`RIR${tag}`} value={row.rir || ""} onChange={e => onChange({ rir: e.target.value })} />
        </label>
        <label className="pair">
          <span className="ios-label">TUT</span>
          <input className="ios-cell num" placeholder="3-1-1" readOnly={readOnly} aria-label={`TUT${tag}`} value={row.tempo || ""} onChange={e => onChange({ tempo: e.target.value })} />
        </label>
      </li>
      <li className="ios-row pair-row">
        <label className="pair">
          <span className="ios-label">Carico</span>
          <input className="ios-cell" placeholder="es. 80 kg, −10%" readOnly={readOnly} aria-label={`Carico indicativo${tag}`} value={row.load || ""} onChange={e => onChange({ load: e.target.value })} />
        </label>
        <label className="pair grow">
          <span className="ios-label">Nota</span>
          <input className="ios-cell" placeholder={multi && k > 0 ? "es. Back-off" : "es. ultima lenta"} readOnly={readOnly} aria-label={`Nota${tag}`} value={row.note || ""} onChange={e => onChange({ note: e.target.value })} />
        </label>
      </li>
    </>
  );
}

// Pannello "Modifica esercizio" del creatore di schede: righe raggruppate come nelle Impostazioni di iPhone.
// Le modifiche valgono subito sulla bozza; "Fatto" chiude.
export default function ExerciseSheet({ open, exercise: ex, catalog, readOnly, onChange, onClose, onDuplicate, onDelete, onReplace }) {
  const [freeMode, setFreeMode] = useState(null);
  const [otherApproach, setOtherApproach] = useState(false);
  if (!ex) return null;
  const set = patch => onChange(patch);

  // Più righe di serie per lo stesso esercizio (6/12), ciascuna con serie, ripetizioni, RIR e TUT propri.
  const rows = exerciseRows(ex);
  const multi = rows.length > 1;
  const setRows = next => set(applyRows(ex, next));
  const editRow = (k, patch) => setRows(rows.map((r, j) => (j === k ? { ...r, ...patch } : r)));
  const freeReps = freeMode ?? rows.some(r => r.reps && !RANGE.test(r.reps));
  const libVideo = ex.exercise_id && catalog.find(c => c.id === ex.exercise_id)?.video_url;
  const rm = rmMethod(ex);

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
              onChange={e => set({ bodyweight: e.target.checked, resistance: e.target.checked ? ex.resistance : false, load: e.target.checked && !ex.load ? "Corpo libero" : ex.load })} />
          </li>
          {/* Corpo libero (Nave 10/12): zavorra in kg addosso (plank, trazioni) o resistenza scritta (Ab roller con elastico). */}
          {ex.bodyweight && (
            <li className="ios-row ex-extra-load">
              <span className="ios-label" id="ex-extra-label">In più</span>
              <div className="seg" role="radiogroup" aria-labelledby="ex-extra-label">
                {[[false, "Zavorra in kg"], [true, "Resistenza"]].map(([v, label]) => (
                  <button key={label} type="button" role="radio" className="seg-btn" disabled={readOnly}
                    aria-checked={Boolean(ex.resistance) === v} aria-selected={Boolean(ex.resistance) === v} onClick={() => set({ resistance: v })}>{label}</button>
                ))}
              </div>
            </li>
          )}
        </ul>

        {/* L'approccio per primo, come nel riepilogo della riga e nell'app dell'atleta (Nave 10/12). */}
        <h3 className="ios-header">Approccio</h3>
        {/* Nave 10/12: dodici pulsanti erano troppi. Una riga con il menu di iOS e, per «Altro», il testo libero. */}
        <ul className="ios-group">
          <li className="ios-row">
            <label className="ios-label" htmlFor="ex-approach">Approccio</label>
            <select id="ex-approach" className="ios-select" disabled={readOnly}
              value={APPROACHES.includes(ex.load) ? ex.load : ex.load || otherApproach ? "__altro" : ""}
              onChange={e => { const v = e.target.value; setOtherApproach(v === "__altro"); set({ load: v === "__altro" ? (APPROACHES.includes(ex.load) ? "" : ex.load || "") : v }); }}>
              <option value="">Nessuno</option>
              {APPROACHES.map(a => <option key={a} value={a}>{a}</option>)}
              <option value="__altro">Altro…</option>
            </select>
            <ChevronDown size={16} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
          </li>
          {(otherApproach || (ex.load && !APPROACHES.includes(ex.load))) && (
            <li className="ios-row">
              <label className="ios-label" htmlFor="ex-load">Altro</label>
              <input id="ex-load" className="ios-input" placeholder="Scrivi un approccio" readOnly={readOnly}
                value={APPROACHES.includes(ex.load) ? "" : ex.load || ""} onChange={e => set({ load: e.target.value })} />
            </li>
          )}
        </ul>
        {rm && (
          <p className="ios-foot">
            Serie target: stesso carico in tutte le serie, ognuna a cedimento; l'atleta non riceve avvisi sulle ripetizioni
            e l'app propone di salire quando nella prima serie fa {rm.rm ? rm.rm + 5 : "RM + 5"} ripetizioni. Scrivi per esempio «Serie target: 3 @ 15 RM».
          </p>
        )}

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
            <small>Per top set e back-off: ripetizioni, carico, RIR o TUT diversi</small>
          </button>
        )}
        {!readOnly && (
          <button type="button" className="ios-foot-link" onClick={() => { if (freeReps) setRows(rows.map(r => ({ ...r, reps: RANGE.test(r.reps) ? r.reps : "" }))); setFreeMode(!freeReps); }}>
            {freeReps ? "Usa minimo e massimo" : "Scrivi le ripetizioni a testo libero (es. max, 30s)"}
          </button>
        )}

        <h3 className="ios-header">Recupero{ex.rest_seconds !== "" && ex.rest_seconds != null ? ` · ${restLabel(ex.rest_seconds)}` : ""}</h3>
        {/* Una riga sola in minuti:secondi (Nave 10/12); il valore esatto resta nel campo Secondi. */}
        <div className="seg ex-rest-seg" role="group" aria-label="Recupero">
          {REST_PRESETS.map(s => (
            <button key={s} type="button" className="seg-btn num" aria-pressed={Number(ex.rest_seconds) === s} aria-selected={Number(ex.rest_seconds) === s}
              aria-label={restLabel(s)} disabled={readOnly} onClick={() => set({ rest_seconds: s })}>{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`}</button>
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
