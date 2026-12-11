import { useEffect, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import "../../styles/orari-prep-1012.css";
import { isWorkoutMeal, toMinutes } from "../../lib/dayPlan.js";
import { VARIANT_KINDS, WEEKDAYS, WEEKEND, WORKDAYS, whenText } from "../../lib/dayVariants.js";

const fromMinutes = m => {
  const v = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
};
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const plusDays = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
// Etichette corte: "Giorni della settimana" andava su due righe nel selettore (Nave 10/12, spazi uniformi).
const KIND_LABELS = { days: "Giorni", shift: "Turno", period: "Periodo" };
const NAMES = { days: "Sabato", shift: "Turno mattina", period: "Ferie" };
const HINTS = {
  days: "Per i giorni della settimana con orari diversi, per esempio il sabato con l'allenamento al mattino.",
  shift: "Per chi lavora a turni: gli orari valgono nei giorni di lavoro della settimana in cui fai questo turno.",
  period: "Per un periodo con orari diversi: ferie, estate, settimane di gara. Vale sopra i giorni e i turni.",
};

// Una variante degli orari (Nave 10/12): quando vale e quali orari cambiano. Gli orari non toccati restano quelli di sempre.
// rows = [{ key, label, def }] come nella pagina Orari; base = gli orari di sempre già scelti dall'atleta.
export default function VariantSheet({ open, onClose, variant = null, rows = [], base = {}, onSave, onDelete, readOnly = false }) {
  const [draft, setDraft] = useState(null);
  const [state, setState] = useState("idle");

  useEffect(() => {
    if (!open) return;
    setDraft(variant ? { ...variant, times: { ...variant.times } } : { id: null, kind: "days", name: "", days: [6], from: "", to: "", times: {} });
    setState("idle");
  }, [open, variant]);

  if (!draft) return null;
  const usual = k => base[k] || rows.find(r => r.key === k)?.def || "";
  const valueOf = k => draft.times[k] || usual(k);
  const set = patch => setDraft(d => ({ ...d, ...patch }));
  const setTime = (k, v) => v && set({ times: { ...draft.times, [k]: v } });
  const reset = k => { const t = { ...draft.times }; delete t[k]; set({ times: t }); };
  const toggleDay = n => set({ days: draft.days.includes(n) ? draft.days.filter(x => x !== n) : [...draft.days, n] });
  const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const changed = rows.filter(r => draft.times[r.key] && draft.times[r.key] !== usual(r.key));
  // Allenamento spostato: pre e post workout possono seguirlo con lo stesso scarto.
  const delta = draft.times.training ? (toMinutes(draft.times.training) ?? 0) - (toMinutes(usual("training")) ?? 0) : 0;
  const followers = rows.filter(r => isWorkoutMeal(r.label));
  const canFollow = delta !== 0 && followers.some(r => valueOf(r.key) !== fromMinutes((toMinutes(usual(r.key)) ?? 0) + delta));
  const follow = () => set({ times: { ...draft.times, ...Object.fromEntries(followers.map(r => [r.key, fromMinutes((toMinutes(usual(r.key)) ?? 0) + delta)])) } });

  const problem = draft.kind === "days" && !draft.days.length ? "Scegli almeno un giorno."
    : draft.kind === "period" && !draft.from ? "Scegli da quando vale."
    : draft.kind === "period" && draft.to && draft.to < draft.from ? "La fine viene prima dell'inizio."
    : !changed.length ? "Cambia almeno un orario." : null;

  const save = async e => {
    e.preventDefault();
    if (problem) { setState("problem"); return; }
    setState("saving");
    try { await onSave({ ...draft, name: draft.name.trim() || NAMES[draft.kind] }); onClose(); } catch { setState("error"); }
  };
  const remove = async () => {
    setState("saving");
    try { await onDelete(draft.id); onClose(); } catch { setState("error"); }
  };

  return (
    <Sheet open={open} onClose={onClose} title={variant ? draft.name || "Orari diversi" : "Nuovi orari diversi"}>
      <form className="stack move-training variant-sheet" onSubmit={save}>
        {!variant && (
          <div className="seg variant-kind" role="radiogroup" aria-label="Quando cambiano gli orari">
            {Object.keys(VARIANT_KINDS).map(k => (
              <button key={k} type="button" role="radio" className="seg-btn" aria-checked={draft.kind === k}
                onClick={() => set({ kind: k, days: k === "days" ? [6] : k === "shift" ? WORKDAYS : [], from: k === "period" ? draft.from || todayIso() : draft.from })}>{KIND_LABELS[k]}</button>
            ))}
          </div>
        )}
        <p className="muted hint" style={{ margin: 0 }}>{HINTS[draft.kind]}</p>

        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="variant-name">Nome</label>
          <input id="variant-name" className="input" maxLength={40} placeholder={NAMES[draft.kind]} value={draft.name} readOnly={readOnly}
            onChange={e => set({ name: e.target.value })} />
        </div>

        {draft.kind === "period" && (
          // Righe iOS invece di due campi affiancati: su iPhone i campi data non si stringono e uscivano dallo schermo (Nave 10/12).
          <div className="ios-group variant-dates">
            <label className="ios-row" htmlFor="variant-from">
              <span className="ios-label">Dal</span>
              <input id="variant-from" type="date" className="ios-date num" value={draft.from || ""} readOnly={readOnly} onChange={e => set({ from: e.target.value })} />
            </label>
            {draft.to ? (
              <div className="ios-row">
                <label className="ios-label" htmlFor="variant-to">Al</label>
                {!readOnly && <button type="button" className="icon-btn variant-reset" aria-label="Senza data di fine" onClick={() => set({ to: "" })}><RotateCcw size={16} strokeWidth={2} aria-hidden="true" /></button>}
                <input id="variant-to" type="date" className="ios-date num" min={draft.from || undefined} value={draft.to} readOnly={readOnly} onChange={e => set({ to: e.target.value })} />
              </div>
            ) : (
              <div className="ios-row">
                <span className="ios-label">Al<small>Senza fine: vale finché non lo togli</small></span>
                {!readOnly && <button type="button" className="btn link" onClick={() => set({ to: plusDays(draft.from || todayIso(), 7) })}>Aggiungi la fine</button>}
              </div>
            )}
          </div>
        )}

        <fieldset className="intake-field variant-days">
          <legend>{draft.kind === "days" ? "In quali giorni" : draft.kind === "shift" ? "Giorni di lavoro del turno" : "Solo in alcuni giorni (facoltativo)"}</legend>
          <div className="intake-chips week">
            {WEEKDAYS.map(([n, label]) => (
              <button key={n} type="button" className="intake-chip day" role="checkbox" aria-checked={draft.days.includes(n)} disabled={readOnly}
                onClick={() => toggleDay(n)}>{label}</button>
            ))}
          </div>
          {!readOnly && (
            <div className="variant-quick">
              <button type="button" className="btn link" aria-pressed={sameSet(draft.days, WEEKEND)} onClick={() => set({ days: WEEKEND })}>Weekend</button>
              <button type="button" className="btn link" aria-pressed={sameSet(draft.days, WORKDAYS)} onClick={() => set({ days: WORKDAYS })}>Lunedì-venerdì</button>
              {draft.kind === "period" && <button type="button" className="btn link" onClick={() => set({ days: [] })}>Tutti i giorni</button>}
            </div>
          )}
          <p className="muted hint" style={{ margin: 0 }}>Vale {whenText(draft)}.</p>
        </fieldset>

        <div className="variant-section">
          <h3>Orari in questi giorni</h3>
          <p className="muted hint">Cambia solo quelli diversi: gli altri restano quelli di sempre.</p>
        </div>
        <ul className="ios-group move-meals">
          {rows.map(r => {
            const own = draft.times[r.key] && draft.times[r.key] !== usual(r.key);
            return (
              <li key={r.key} className={`ios-row move-row move-meal${own ? " variant-own" : ""}`}>
                <span className="ios-label"><strong>{r.label}</strong>
                  {own && !readOnly ? (
                    // Il ritorno a "come sempre" sta sotto il nome: così il nome resta su una riga (Nave 10/12).
                    <button type="button" className="variant-back" aria-label={`${r.label}: torna come sempre (${usual(r.key)})`} onClick={() => reset(r.key)}>
                      <RotateCcw size={13} strokeWidth={2.25} aria-hidden="true" />Di solito <span className="num">{usual(r.key)}</span>
                    </button>
                  ) : <small>{own ? <>Di solito <span className="num">{usual(r.key)}</span></> : "Come sempre"}</small>}
                  {r.key === "training" && canFollow && !readOnly && (
                    <button type="button" className="btn link move-follow" onClick={follow}>Sposta anche pre e post workout</button>
                  )}
                </span>
                <input type="time" className="input num move-time" aria-label={`${r.label} in questi giorni`} value={valueOf(r.key)} readOnly={readOnly}
                  onChange={e => setTime(r.key, e.target.value)} />
              </li>
            );
          })}
        </ul>

        {state === "problem" && problem && <p className="error" role="alert" style={{ margin: 0 }}>{problem}</p>}
        {state === "error" && <p className="error" role="alert" style={{ margin: 0 }}>Non sono riuscito a salvare: controlla la connessione e riprova.</p>}
        {!readOnly && variant && (
          <div className="ios-group">
            <button type="button" className="ios-row danger variant-delete" disabled={state === "saving"} onClick={remove}>
              <Trash2 size={18} strokeWidth={2} aria-hidden="true" />Elimina questi orari
            </button>
          </div>
        )}
        {!readOnly && (
          // Salva resta sempre in fondo al foglio, a portata di pollice, anche con la lista lunga.
          <div className="variant-actions">
            <button type="submit" className="btn lg block" disabled={state === "saving"}>{state === "saving" ? "Salvo…" : "Salva questi orari"}</button>
          </div>
        )}
      </form>
    </Sheet>
  );
}
