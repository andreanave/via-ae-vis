import { useRef, useState } from "react";
import { rmMethod } from "../../lib/progression.js";
import { rirForSet, rirParts } from "../../lib/trainingRotation.js";
import { ChevronDown, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { VideoField } from "./ExerciseVideo.jsx";
import Stepper from "../../ui/Stepper.jsx";
import { APPROACHES, approachNames } from "../../lib/trainingMethods.js";
import { usePractice } from "../../lib/practice.js";
import { applyRows, exerciseRows, restLabel } from "../../lib/programEdit.js";
import { isSolo } from "../../lib/soloState.js";

// Recuperi a portata di tocco: ogni altro valore si scrive nel campo Secondi (Nave 24/12: niente elenco da configurare).
const REST_PRESETS = [45, 60, 90, 120, 150, 180, 240];
const RANGE = /^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/;
// Ripetizioni come minimo e massimo; restano salvate come "6-8" (o "10" se uguali).
const rangeText = (a, b) => (a === "" && b === "" ? "" : b === "" || a === b ? String(a === "" ? b : a) : a === "" ? String(b) : `${a}-${b}`);

// Campo numerico compatto per minimo e massimo delle ripetizioni, sulla stessa riga ("6 – 8").
function RepBox({ id, label, value, readOnly, onChange, onBlur, digits = 3 }) {
  return (
    <input id={id} className="ios-cell num rep-box" inputMode="numeric" aria-label={label} placeholder="—" readOnly={readOnly}
      value={value} onFocus={e => e.target.select()} onBlur={onBlur} onChange={e => { const v = e.target.value.replace(/[^\d]/g, "").slice(0, digits); onChange(v === "" ? "" : Number(v)); }} />
  );
}

// Come si scrivono le ripetizioni di una riga (Nave 13/12): numero fisso (4 × 8), da–a (4 × 8-12), RM, secondi,
// a cedimento o testo libero. Resta tutto nel testo delle ripetizioni ("8", "8-12", "15 RM", "30 s", "max").
export const REP_MODES = {
  fixed: { label: "Fisse" },
  range: { label: "Da – a" },
  rm: { label: "RM" },
  seconds: { label: "Secondi" },
  max: { label: "A cedimento" },
  free: { label: "Testo libero" },
};
export const repMode = reps => {
  const t = String(reps || "").trim();
  if (!t) return null;
  if (/^\d+$/.test(t)) return "fixed";
  if (/^\d+\s*[-–]\s*\d+$/.test(t)) return "range";
  if (/^\d+\s*RM$/i.test(t)) return "rm";
  if (/^\d+\s*(s|sec|secondi)$/i.test(t)) return "seconds";
  if (/^max$/i.test(t)) return "max";
  return "free";
};
// Caselle del RIR per serie → testo: vuote = come la serie prima; tutte uguali = un numero solo.
export const joinRir = cells => {
  if (cells.every(x => !x)) return "";
  const filled = [];
  cells.forEach((x, j) => filled.push(x || filled[j - 1] || cells.find(Boolean)));
  return filled.every(x => x === filled[0]) ? filled[0] : filled.join("-");
};
const numIn = t => (String(t || "").match(/\d+/) || [""])[0];

function RowFields({ row, k, multi, readOnly, onChange, mode: askedMode, onMode }) {
  const { training } = usePractice();
  const approaches = approachNames();
  const reps = String(row.reps || "");
  // Nave 14/12: scegliere l'approccio cambiava i campi della riga (Isometrica → secondi, Serie target → RM) e la riga
  // sembrava svuotarsi. Ora l'approccio non tocca mai la riga: il modo si cambia solo dal menu «Ripetizioni».
  const mode = askedMode || repMode(reps) || training.repMode;
  // Minimo e massimo si scrivono uno alla volta (Nave 14/12): finché si scrive non si corregge niente, altrimenti
  // il primo «1» di «12» nel massimo diventava più piccolo del minimo e lo sovrascriveva. Si sistemano solo all'uscita.
  const [edit, setEdit] = useState(null);
  const m = reps.match(RANGE);
  const parsed = { lo: m ? Number(m[1]) : "", hi: m ? Number(m[2] || m[1]) : "" };
  const { lo, hi } = edit && edit.reps === reps ? edit : parsed;
  // L'ultimo numero scritto resta in memoria: passando a «A cedimento» e tornando indietro non si perde.
  const lastNumber = useRef(numIn(reps));
  if (numIn(reps)) lastNumber.current = numIn(reps);
  const tag = multi ? ` riga ${k + 1}` : "";
  const id = `ex-r${k}`;
  // Il modo scelto resta fermo mentre si scrive: «8» scritto nel minimo non trasforma la riga in ripetizioni fisse.
  const change = patch => { if (!askedMode) onMode(mode); onChange(patch); };
  const writeRange = (a, b) => { const text = rangeText(a, b); setEdit({ lo: a, hi: b, reps: text }); change({ reps: text }); };
  const tidyRange = () => { if (lo !== "" && hi !== "" && lo > hi) writeRange(hi, lo); };
  const pickMode = next => {
    onMode(next);
    const n = numIn(reps) || lastNumber.current;
    if (next === "range") {
      if (mode === "range") return;
      setEdit({ lo: n ? Number(n) : "", hi: "", reps: n });
      onChange({ reps: n });
      return;
    }
    const text = next === "fixed" ? n : next === "rm" ? (n ? `${n} RM` : "") : next === "seconds" ? (n ? `${n} s` : "") : next === "max" ? "max" : reps;
    onChange({ reps: text });
  };
  return (
    <>
      <li className="ios-row">
        <span className="ios-label">Serie</span>
        <Stepper label={`Serie${tag}`} min={1} max={20} value={row.sets} disabled={readOnly} onChange={v => onChange({ sets: v === "" ? 1 : v })} />
      </li>
      {k > 0 && (
        <li className="ios-row">
          <label className="ios-label" htmlFor={`${id}-appr`}>Approccio della riga</label>
          <select id={`${id}-appr`} className="ios-select" disabled={readOnly} value={row.approach || ""} onChange={e => onChange({ approach: e.target.value })}>
            <option value="">Come la prima riga</option>
            {[...approaches, ...(row.approach && !approaches.includes(row.approach) ? [row.approach] : [])].map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <ChevronDown size={16} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
        </li>
      )}
      <li className="ios-row rep-row">
        <label className="ios-label" htmlFor={`${id}-mode`}>Ripetizioni</label>
        <select id={`${id}-mode`} className="ios-select rep-mode" disabled={readOnly} value={mode} onChange={e => pickMode(e.target.value)}>
          {Object.entries(REP_MODES).map(([key, x]) => <option key={key} value={key}>{x.label}</option>)}
        </select>
        {mode === "range" && (
          <span className="rep-range">
            <RepBox id={`${id}-lo`} label={`Ripetizioni minime${tag}`} value={lo} readOnly={readOnly}
              digits={2} onChange={v => writeRange(v, hi)} onBlur={tidyRange} />
            <span aria-hidden="true">–</span>
            <RepBox id={`${id}-hi`} label={`Ripetizioni massime${tag}`} value={hi} readOnly={readOnly}
              digits={2} onChange={v => writeRange(lo, v)} onBlur={tidyRange} />
          </span>
        )}
        {["fixed", "rm", "seconds"].includes(mode) && (
          <span className="rep-range">
            <RepBox id={`${id}-n`} label={`${mode === "seconds" ? "Secondi" : mode === "rm" ? "RM" : "Ripetizioni"}${tag}`} value={numIn(row.reps) === "" ? "" : Number(numIn(row.reps))} readOnly={readOnly}
              onChange={v => change({ reps: v === "" ? "" : mode === "rm" ? `${v} RM` : mode === "seconds" ? `${v} s` : String(v) })} />
            {mode !== "fixed" && <span className="muted">{mode === "rm" ? "RM" : "s"}</span>}
          </span>
        )}
        {mode === "max" && <span className="muted">fino a cedimento</span>}
      </li>
      {mode === "free" && (
        <li className="ios-row">
          <label className="ios-label" htmlFor={`${id}-reps`}>Testo</label>
          <input id={`${id}-reps`} className="ios-input" placeholder="es. 10+5+5, AMRAP 8 min" readOnly={readOnly} value={row.reps} onChange={e => change({ reps: e.target.value })} />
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
      {/* RIR diviso sulle serie (Nave 19/12): una casella per serie, scritte insieme come «1-1-0». */}
      {(Number(row.sets) || 1) > 1 && (Number(row.sets) || 1) <= 8 && (
        <li className="ios-row rir-cells">
          <span className="ios-label">RIR per serie</span>
          <span className="rir-cells-list">
            {Array.from({ length: Number(row.sets) || 1 }, (_, i) => {
              const parts = rirParts(row.rir) || (row.rir ? [String(row.rir)] : []);
              const cur = rirParts(row.rir) ? parts[i] ?? "" : i === 0 ? row.rir || "" : "";
              return (
                <label key={i} className="rir-cell">
                  <small>S{i + 1}</small>
                  <input className="ios-cell num" inputMode="numeric" readOnly={readOnly} placeholder={rirForSet(row.rir, i) || "—"}
                    aria-label={`RIR serie ${i + 1}${tag}`} value={cur} maxLength={3}
                    onFocus={e => e.target.select()}
                    onChange={e => {
                      const n = Number(row.sets) || 1;
                      const base = Array.from({ length: n }, (_, j) => String(rirForSet(row.rir, j) ?? ""));
                      base[i] = e.target.value.replace(/[^\d.,]/g, "");
                      onChange({ rir: joinRir(base) });
                    }} />
                </label>
              );
            })}
          </span>
        </li>
      )}
      {rirParts(row.rir) && rirParts(row.rir).length > (Number(row.sets) || 1) && (
        <li className="ios-row rir-split" aria-live="polite">
          <span className="muted">Ci sono più RIR ({rirParts(row.rir).length}) che serie: quelli in più non si usano.</span>
        </li>
      )}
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
export default function ExerciseSheet({ open, exercise: ex, catalog, readOnly, onChange, onClose, onDuplicate, onDelete, onReplace, dock = false }) {
  const { training } = usePractice();
  const [modes, setModes] = useState({}); // modo scelto per riga, finché il numero non è scritto
  const [otherApproach, setOtherApproach] = useState(false);
  if (!ex) return null;
  const set = patch => onChange(patch);
  // Le metodiche del coach; quella già scelta resta nel menu anche se poi l'ha spenta.
  const active = approachNames();
  const approaches = APPROACHES.includes(ex.load) && !active.includes(ex.load) ? [...active, ex.load] : active;

  // Più righe di serie per lo stesso esercizio (6/12), ciascuna con serie, ripetizioni, RIR e TUT propri.
  const rows = exerciseRows(ex);
  const multi = rows.length > 1;
  const setRows = next => set(applyRows(ex, next));
  const editRow = (k, patch) => setRows(rows.map((r, j) => (j === k ? { ...r, ...patch } : r)));
  const libVideo = ex.exercise_id && catalog.find(c => c.id === ex.exercise_id)?.video_url;
  const rm = rmMethod(ex);

  return (
    <Sheet open={open} onClose={onClose} title="Modifica esercizio" wide dock={dock}>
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
          {/* Unilaterale (Nave 19/12 sera): nella seduta l'atleta segna le ripetizioni di arto debole e forte. */}
          <li className="ios-row">
            <label className="ios-label" htmlFor="ex-uni">Unilaterale<small>Ripetizioni separate per arto debole e forte</small></label>
            <input id="ex-uni" type="checkbox" role="switch" className="ios-switch" disabled={readOnly} checked={Boolean(ex.unilateral)}
              onChange={e => set({ unilateral: e.target.checked })} />
          </li>
        </ul>

        {/* L'approccio per primo, come nel riepilogo della riga e nell'app dell'atleta (Nave 10/12). */}
        <h3 className="ios-header">Approccio</h3>
        {/* Nave 10/12: dodici pulsanti erano troppi. Una riga con il menu di iOS e, per «Altro», il testo libero. */}
        <ul className="ios-group">
          <li className="ios-row">
            <label className="ios-label" htmlFor="ex-approach">Approccio</label>
            <select id="ex-approach" className="ios-select" disabled={readOnly}
              value={approaches.includes(ex.load) ? ex.load : ex.load || otherApproach ? "__altro" : ""}
              onChange={e => {
                const v = e.target.value; setOtherApproach(v === "__altro");
                const patch = { load: v === "__altro" ? (approaches.includes(ex.load) ? "" : ex.load || "") : v };
                // Serie target porta con sé le ripetizioni in RM (Nave 19/12): il numero già scritto resta, diventa «N RM».
                if (v === "Serie target") {
                  const next = rows.map(r => (repMode(r.reps) === "rm" ? r : { ...r, reps: numIn(r.reps) ? `${numIn(r.reps)} RM` : "" }));
                  Object.assign(patch, applyRows(ex, next));
                  setModes(Object.fromEntries(rows.map((_, k) => [k, "rm"])));
                }
                set(patch);
              }}>
              <option value="">Nessuno</option>
              {/* Metodiche spente dal coach (Nave 19/12): non compaiono, tranne quella già scelta. */}
              {approaches.map(a => <option key={a} value={a}>{a}</option>)}
              <option value="__altro">Altro…</option>
            </select>
            <ChevronDown size={16} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
          </li>
          {(otherApproach || (ex.load && !approaches.includes(ex.load))) && (
            <li className="ios-row">
              <label className="ios-label" htmlFor="ex-load">Altro</label>
              <input id="ex-load" className="ios-input" placeholder="Scrivi un approccio" readOnly={readOnly}
                value={approaches.includes(ex.load) ? "" : ex.load || ""} onChange={e => set({ load: e.target.value })} />
            </li>
          )}
        </ul>
        {rm && (
          <p className="ios-foot">
            Serie target: stesso carico in tutte le serie, ognuna a cedimento; {isSolo() ? "non arrivano" : "l'atleta non riceve"} avvisi sulle ripetizioni
            e l'app propone di salire quando nella prima serie fa {rm.rm ? rm.rm + training.rmBonus : `RM + ${training.rmBonus}`} ripetizioni. Scrivi per esempio «Serie target: 3 @ 15 RM».
          </p>
        )}

        <h3 className="ios-header">Serie e ripetizioni</h3>
        {rows.map((row, k) => (
          <div key={k} className="ex-row-block">
            {multi && (
              <div className="ex-row-head">
                <span className="ios-sub">Riga {k + 1}</span>
                {!readOnly && (
                  <button type="button" className="btn link danger" onClick={() => { setRows(rows.filter((_, j) => j !== k)); setModes(x => Object.fromEntries(Object.entries(x).filter(([j]) => +j !== k).map(([j, v]) => [+j > k ? +j - 1 : +j, v]))); }}>
                    <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Togli la riga {k + 1}
                  </button>
                )}
              </div>
            )}
            <ul className="ios-group">
              <RowFields row={row} k={k} multi={multi} readOnly={readOnly} onChange={patch => editRow(k, patch)}
                mode={modes[k]} onMode={v => setModes(x => ({ ...x, [k]: v }))} />
            </ul>
          </div>
        ))}
        {!readOnly && (
          <button type="button" className="pe-add ex-row-add" onClick={() => setRows([...rows, { ...rows.at(-1), sets: 1 }])}>
            <Plus size={18} strokeWidth={2} aria-hidden="true" />Aggiungi una riga di serie
            <small>Per top set e back-off: approccio, ripetizioni, carico, RIR o TUT diversi</small>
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
            <span className="ios-label">Riscaldamento<small>Minimo indicativo: non si registrano</small></span>
            <Stepper label="Serie di riscaldamento" min={0} max={3} value={ex.warmup_sets ?? 0} disabled={readOnly || ex.bodyweight} onChange={v => set({ warmup_sets: v === "" ? 0 : v })} />
          </li>
        </ul>

        <h3 className="ios-header">{isSolo() ? "Indicazioni" : "Indicazioni per l'atleta"}</h3>
        <ul className="ios-group">
          <li className="ios-row stacked">
            <label className="ios-label" htmlFor="ex-notes">Note</label>
            <textarea id="ex-notes" className="ios-area" rows={2} placeholder="Tecnica, varianti…" readOnly={readOnly} value={ex.notes || ""} onChange={e => set({ notes: e.target.value })} />
          </li>
          <li className="ios-row">
            <label className="ios-label" htmlFor="ex-film">Da filmare</label>
            <input id="ex-film" className="ios-input" placeholder="es. ultima serie di lato" readOnly={readOnly} value={ex.film || ""} onChange={e => set({ film: e.target.value })} />
          </li>
          <VideoField id="ex-video" name={ex.name} value={ex.video_url} fallback={libVideo} readOnly={readOnly} onChange={v => set({ video_url: v })} />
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
