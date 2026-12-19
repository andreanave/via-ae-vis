import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { MARK_LEGEND } from "../../lib/coachMarks.js";

// Segno del coach su un dato dello storico (Nave 19/12): colore della legenda, nota e, se vuole, visibile all'atleta.
export function MarkSheet({ open, title, mark, legend, onSave, onClose, onEditLegend }) {
  const [color, setColor] = useState("");
  const [note, setNote] = useState("");
  const [shared, setShared] = useState(false);
  const [state, setState] = useState("idle");
  useEffect(() => { if (open) { setColor(mark?.color || ""); setNote(mark?.note || ""); setShared(Boolean(mark?.shared)); setState("idle"); } }, [open, mark]);
  const save = async (patch = {}) => {
    setState("busy");
    try { await onSave({ color, note, shared, ...patch }); onClose(); } catch { setState("error"); }
  };
  return (
    <Sheet open={open} onClose={onClose} title={title || "Segna"}>
      <div className="ios-form mark-form">
        <div className="mark-legend" role="radiogroup" aria-label="Colore">
          {legend.map(x => (
            <button key={x.key} type="button" role="radio" aria-checked={color === x.key} className={`mark-opt${color === x.key ? " on" : ""}`}
              onClick={() => setColor(c => (c === x.key ? "" : x.key))}>
              <i style={{ background: x.color }} aria-hidden="true" /><span>{x.label}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn link sm" onClick={onEditLegend}>Cambia la legenda</button>
        <label className="ios-header" htmlFor="mark-note">Nota (si legge passandoci sopra o toccando il segno)</label>
        <textarea id="mark-note" className="ios-area" rows={3} maxLength={1000} placeholder="Es. primo 100 kg, gomito dolorante, cambiato cavo" value={note} onChange={e => setNote(e.target.value)} />
        <ul className="ios-group">
          <li className="ios-row">
            <label className="ios-label" htmlFor="mark-shared">Lo vede anche l'atleta<small>Spento: resta solo per te</small></label>
            <input id="mark-shared" type="checkbox" role="switch" className="ios-switch" checked={shared} onChange={e => setShared(e.target.checked)} />
          </li>
        </ul>
        {state === "error" && <p className="error" role="alert">Non salvato: controlla la connessione e riprova.</p>}
        <div className="sheet-cta">
          <button type="button" className="btn block" disabled={state === "busy"} onClick={() => save()}>Salva</button>
          {mark && <button type="button" className="btn ghost block" disabled={state === "busy"} onClick={() => save({ color: "", note: "" })}><Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Togli il segno</button>}
        </div>
      </div>
    </Sheet>
  );
}

// Legenda dei colori del coach: nomi e colori suoi, si possono aggiungere voci (valgono per tutti i suoi atleti).
export function LegendSheet({ open, legend, onSave, onClose }) {
  const [list, setList] = useState(legend);
  useEffect(() => { if (open) setList(legend); }, [open, legend]);
  const edit = (i, patch) => setList(l => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <Sheet open={open} onClose={onClose} title="Legenda dei colori">
      <div className="ios-form">
        <ul className="ios-group legend-edit">
          {list.map((x, i) => (
            <li key={x.key} className="ios-row">
              <input type="color" className="legend-color" aria-label={`Colore di ${x.label || "voce"}`} value={x.color} onChange={e => edit(i, { color: e.target.value })} />
              <input className="ios-input" aria-label="Significato" value={x.label} maxLength={120} onChange={e => edit(i, { label: e.target.value })} />
              <button type="button" className="icon-btn" aria-label={`Togli ${x.label}`} onClick={() => setList(l => l.filter((_, j) => j !== i))}><Trash2 size={18} strokeWidth={1.5} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
        <button type="button" className="pe-add" onClick={() => setList(l => [...l, { key: `k${Date.now().toString(36)}`, color: "#8fb3a3", label: "" }])}>
          <Plus size={18} strokeWidth={2} aria-hidden="true" />Aggiungi un colore
        </button>
        <div className="sheet-cta">
          <button type="button" className="btn block" onClick={() => { onSave(list.filter(x => x.label.trim())); onClose(); }}>Salva la legenda</button>
          <button type="button" className="btn ghost block" onClick={() => { onSave(null); onClose(); }}>Torna a quella di partenza</button>
        </div>
        <p className="ios-foot">Di partenza: {MARK_LEGEND.length} colori del foglio di Rep Count.</p>
      </div>
    </Sheet>
  );
}
