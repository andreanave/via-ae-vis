import { useEffect, useId, useRef } from "react";
import { ChevronDown, Copy, GripVertical, Link2, Plus, Split, Trash2, X } from "lucide-react";
import { MAPS, QUESTION_TYPES } from "../../lib/intake.js";
import { conditionParents, conditionText, conditionValues, hasOptions, mapsFor, questionSummary } from "../../lib/intakeEdit.js";

// Una domanda del questionario base: chiusa è una riga da leggere, aperta mostra tutto quello che si può cambiare.
export default function IntakeQuestion({ form, sectionIndex, question: q, open, onToggle, onPatch, onMove, onDuplicate, onRemove, readOnly, grip, item, problem }) {
  const id = useId();
  const input = useRef(null);
  useEffect(() => {
    if (!open) return;
    if (!q.label) input.current?.focus({ preventScroll: true });
    input.current?.closest("li")?.scrollIntoView({ block: "nearest" });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const condition = conditionText(form, q);

  return (
    <li {...item} className={`iq-item${open ? " open" : ""}`}>
      <div className="iq-row">
        {!readOnly && (
          <button type="button" className="iq-grip" aria-label={`Trascina per spostare «${q.label || "nuova domanda"}» (frecce su e giù)`} {...grip}><GripVertical size={18} strokeWidth={1.75} aria-hidden="true" /></button>
        )}
        <button type="button" className="iq-open" aria-expanded={open} aria-controls={`${id}-body`} onClick={onToggle}>
          <span className="iq-text">
            <strong>{q.label || "Domanda nuova"}{q.required && <span className="intake-req" title="Obbligatoria"> *</span>}</strong>
            <small>{questionSummary(q)}</small>
            {(condition || q.maps_to) && (
              <span className="iq-tags">
                {q.maps_to && <span><Link2 size={13} aria-hidden="true" />{MAPS[q.maps_to]}</span>}
                {condition && <span><Split size={13} aria-hidden="true" />{condition}</span>}
              </span>
            )}
          </span>
          <ChevronDown size={18} strokeWidth={2} className="iq-chevron" aria-hidden="true" />
        </button>
      </div>
      {open && (
        <fieldset id={`${id}-body`} className="iq-body" disabled={readOnly}>
          <legend className="sr-only">Modifica la domanda</legend>
          <label className="iq-field wide"><span>Domanda</span>
            <input ref={input} className="input" value={q.label} maxLength={300} placeholder="Per esempio: Quante ore dormi?" onChange={e => onPatch({ label: e.target.value })} /></label>
          <label className="iq-field"><span>Tipo di risposta</span>
            <select className="input" value={q.type} onChange={e => onPatch({ type: e.target.value })}>
              {Object.entries(QUESTION_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></label>
          {q.type === "number" && (
            <label className="iq-field"><span>Unità di misura</span>
              <input className="input" value={q.unit || ""} maxLength={20} placeholder="kg, cm, ore…" onChange={e => onPatch({ unit: e.target.value })} /></label>
          )}
          {hasOptions(q.type) && <Options value={q.options || []} fixed={q.maps_to === "allergens" || q.maps_to === "other_days"} onChange={options => onPatch({ options })} />}
          {problem && <p className="error wide" role="alert">{problem}</p>}
          <label className="iq-field wide"><span>Suggerimento sotto la domanda</span>
            <input className="input" value={q.hint || ""} maxLength={300} placeholder="Facoltativo" onChange={e => onPatch({ hint: e.target.value })} /></label>
          <Condition form={form} question={q} onPatch={onPatch} />
          <MapField form={form} question={q} onPatch={onPatch} />
          {form.sections.length > 1 && (
            <label className="iq-field"><span>Sezione</span>
              <select className="input" value={sectionIndex} onChange={e => onMove(Number(e.target.value))}>
                {form.sections.map((s, i) => <option key={i} value={i}>{s.title || `Sezione ${i + 1}`}</option>)}
              </select></label>
          )}
          <div className="iq-foot wide">
            <label className="iq-switch"><input type="checkbox" role="switch" className="ios-switch" checked={Boolean(q.required)} onChange={e => onPatch({ required: e.target.checked || undefined })} />Obbligatoria</label>
            {!readOnly && (
              <span className="iq-tools">
                <button type="button" className="btn ghost sm" onClick={onDuplicate}><Copy size={16} aria-hidden="true" />Duplica</button>
                <button type="button" className="btn ghost sm danger-text" onClick={onRemove}><Trash2 size={16} aria-hidden="true" />Elimina</button>
              </span>
            )}
          </div>
        </fieldset>
      )}
    </li>
  );
}

// Le scelte, una per campo: Invio ne aggiunge un'altra, incollando un elenco si riempiono tutte.
function Options({ value, fixed, onChange }) {
  const list = useRef(null);
  const focus = i => setTimeout(() => list.current?.querySelectorAll("input")[i]?.focus(), 0);
  if (fixed) return <p className="iq-note wide">Le scelte sono quelle dell'app ({value.length}), così la risposta arriva al posto giusto.</p>;
  const insert = i => { onChange([...value.slice(0, i), "", ...value.slice(i)]); focus(i); };
  return (
    <div className="iq-field wide" role="group" aria-label="Scelte">
      <span>Scelte</span>
      <ul className="iq-options" ref={list}>
        {value.map((o, i) => (
          <li key={i}>
            <input className="input" aria-label={`Scelta ${i + 1}`} value={o} maxLength={120}
              onChange={e => onChange(value.map((x, k) => (k === i ? e.target.value : x)))}
              onPaste={e => {
                const lines = e.clipboardData.getData("text").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
                if (lines.length > 1) { e.preventDefault(); onChange([...value.slice(0, i), ...lines, ...value.slice(i + (o ? 0 : 1))]); }
              }}
              onKeyDown={e => {
                if (e.key === "Enter") { e.preventDefault(); insert(i + 1); }
                if (e.key === "Backspace" && !o && value.length > 1) { e.preventDefault(); onChange(value.filter((_, k) => k !== i)); focus(Math.max(0, i - 1)); }
              }} />
            <button type="button" className="icon-btn" aria-label={`Togli ${o || `la scelta ${i + 1}`}`} onClick={() => onChange(value.filter((_, k) => k !== i))}><X size={16} strokeWidth={2} aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn ghost sm iq-add-option" onClick={() => insert(value.length)}><Plus size={16} aria-hidden="true" />Aggiungi una scelta</button>
    </div>
  );
}

function Condition({ form, question: q, onPatch }) {
  const parents = conditionParents(form, q.key);
  if (!parents.length && !q.show_if) return null;
  const parent = parents.find(x => x.key === q.show_if?.key);
  return (
    <>
      <label className="iq-field"><span>Quando compare</span>
        <select className="input" value={parent?.key || ""} onChange={e => {
          const next = parents.find(x => x.key === e.target.value);
          onPatch({ show_if: next ? { key: next.key, is: conditionValues(next)[0][0] } : undefined });
        }}>
          <option value="">Sempre</option>
          {parents.map(x => <option key={x.key} value={x.key}>Dopo «{x.label}»</option>)}
        </select></label>
      {parent && (
        <label className="iq-field"><span>Se la risposta è</span>
          <select className="input" value={q.show_if.any ? "*" : `=${q.show_if.is}`} onChange={e => onPatch({ show_if: e.target.value === "*" ? { key: parent.key, any: true } : { key: parent.key, is: e.target.value.slice(1) } })}>
            {conditionValues(parent).map(([v, text]) => <option key={v} value={`=${v}`}>{text}</option>)}
            <option value="*">Una qualsiasi</option>
          </select></label>
      )}
    </>
  );
}

function MapField({ form, question: q, onPatch }) {
  const maps = mapsFor(form, q);
  if (!maps.length) return null;
  return (
    <label className="iq-field"><span>La risposta va anche in</span>
      <select className="input" value={q.maps_to || ""} onChange={e => onPatch({ maps_to: e.target.value || undefined })}>
        <option value="">Solo nella scheda</option>
        {maps.map(m => <option key={m} value={m}>{MAPS[m]}</option>)}
      </select></label>
  );
}
