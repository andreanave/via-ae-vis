import { useState } from "react";
import { History, Pencil, Pin, X } from "lucide-react";
import { formatDay } from "../../lib/format.js";

// Note dell'atleta su un esercizio (Nave 22/12). Due tipi: «Per 2 allenamenti» (si rivede nei due allenamenti dopo con
// quell'esercizio e poi sparisce) e «Fissa» (resta finché l'atleta non la toglie).

// Sopra le serie: la nota fissa e quella riportata dalle volte scorse.
export function CarriedNotes({ pinned, last, readOnly, onPin, onEdit, onUnpin, onDrop }) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      {(pinned || editing) && (
        <div className="prev-note is-pinned" role="note" aria-label="Nota fissa">
          <Pin size={18} strokeWidth={1.5} aria-hidden="true" />
          <div className="prev-note-text">
            <span className="eyebrow">Nota fissa</span>
            {editing
              ? <textarea className="input" rows={2} aria-label="Nota fissa" autoFocus maxLength={1000} value={pinned} onChange={e => onEdit(e.target.value)} onBlur={() => setEditing(false)} />
              : <span className="pre">{pinned}</span>}
            {!readOnly && !editing && (
              <span className="prev-note-actions">
                <button type="button" className="btn link sm" onClick={() => setEditing(true)}><Pencil size={14} strokeWidth={1.75} aria-hidden="true" />Modifica</button>
                <button type="button" className="btn link sm" onClick={onUnpin}><X size={14} strokeWidth={2} aria-hidden="true" />Togli</button>
              </span>
            )}
          </div>
        </div>
      )}
      {last && (
        <div className="prev-note" role="note" aria-label={`La tua nota del ${formatDay(last.day)}`}>
          <History size={18} strokeWidth={1.5} aria-hidden="true" />
          <div className="prev-note-text">
            <span className="eyebrow">Nota di {formatDay(last.day)}{last.left === 1 ? " · ultima volta che la vedi" : ""}</span>
            <span className="pre">{last.text}</span>
            {!readOnly && (
              <span className="prev-note-actions">
                <button type="button" className="btn link sm" onClick={() => onPin(last.text)}><Pin size={14} strokeWidth={1.75} aria-hidden="true" />Tienila fissa</button>
                <button type="button" className="btn link sm" onClick={onDrop}><X size={14} strokeWidth={2} aria-hidden="true" />Togli</button>
              </span>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// Sotto le serie: la nota di oggi, con quanto deve durare.
export function TodayNote({ id, note, isPinned, readOnly, onChange, onPin, onUnpin }) {
  return (
    <>
      <label htmlFor={id} className="eyebrow">Nota sull'esercizio</label>
      <textarea id={id} className="input" rows={2} readOnly={readOnly} autoFocus={!note} maxLength={1000}
        placeholder="Sensazioni, dolori, tecnica: vale per tutto l'esercizio" value={note} onChange={e => onChange(e.target.value)} />
      {!readOnly && (
        <div className="ex-note-keep">
          <div className="seg" role="radiogroup" aria-label="Per quanto tenere la nota">
            {[[false, "Per 2 allenamenti"], [true, "Fissa"]].map(([k, label]) => (
              <button key={label} type="button" role="radio" className="seg-btn" aria-checked={isPinned === k} aria-selected={isPinned === k} disabled={!note.trim()}
                onClick={() => (k ? onPin(note) : isPinned && onUnpin())}>{label}</button>
            ))}
          </div>
          <p className="muted hint">{isPinned ? "La ritrovi ogni volta, finché non la togli." : "La ritrovi nei prossimi 2 allenamenti con questo esercizio, poi sparisce."}</p>
        </div>
      )}
    </>
  );
}
