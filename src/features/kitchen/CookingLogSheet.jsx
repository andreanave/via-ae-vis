import { useEffect, useState } from "react";
import Sheet from "../../ui/Sheet.jsx";
import Stepper from "../../ui/Stepper.jsx";
import { todayIso } from "../../lib/format.js";

export const COOK_METHODS = ["Bollito", "Padella", "Forno", "Vapore", "Piastra", "Friggitrice ad aria", "Microonde"];
const num = v => Number(String(v).replace(",", "."));

// Pannello "Registra una cottura": crudo, cotto, data, porzioni, cottura e note. Solo pesi pesati, nessuna stima.
export default function CookingLogSheet({ open, onClose, initial, onSave, onDelete, busy, error, foods = [] }) {
  const [f, setF] = useState(null);
  useEffect(() => {
    if (open) setF({ food_name: "", raw_g: "", cooked_g: "", cooked_on: todayIso(), portions: 1, method: null, notes: "", ...initial,
      raw_g: initial?.raw_g ? String(initial.raw_g).replace(".", ",") : "", cooked_g: initial?.cooked_g ? String(initial.cooked_g).replace(".", ",") : "" });
  }, [open, initial]);
  if (!f) return null;
  const set = patch => setF({ ...f, ...patch });
  const valid = f.food_name.trim() && num(f.raw_g) > 0 && num(f.cooked_g) > 0;
  const perPortion = valid && f.portions > 0 ? Math.round(num(f.cooked_g) / f.portions) : null;
  const submit = e => {
    e.preventDefault();
    if (!valid) return;
    onSave({ ...(f.id ? { id: f.id } : {}), food_name: f.food_name.trim(), raw_g: num(f.raw_g), cooked_g: num(f.cooked_g), cooked_on: f.cooked_on,
      portions: f.portions || 1, method: f.method || null, notes: f.notes.trim(),
      ...(f.id ? { portions_taken: Math.min(f.portions_taken || 0, f.portions || 1) } : {}) });
  };
  return (
    <Sheet open={open} onClose={onClose} title={f.id ? "Modifica la cottura" : "Registra una cottura"}>
      <form className="stack cook-form" onSubmit={submit}>
        <div className="ios-group">
          {foods.length > 0 && (
            <label className="ios-row"><span className="ios-label">Alimento</span>
              <select className="ios-input ios-select" value={foods.some(x => x.name === f.food_name) ? f.food_name : "@altro"} onChange={e => set({ food_name: e.target.value === "@altro" ? "" : e.target.value })}>
                {foods.map(x => <option key={x.name} value={x.name}>{x.name}</option>)}
                <option value="@altro">Un altro alimento…</option>
              </select></label>
          )}
          {(foods.length === 0 || !foods.some(x => x.name === f.food_name)) && (
            <label className="ios-row"><span className="ios-label">{foods.length ? "Quale" : "Alimento"}</span>
              <input className="ios-input" value={f.food_name} maxLength={120} placeholder="Es. riso basmati" onChange={e => set({ food_name: e.target.value })} /></label>
          )}
          <label className="ios-row"><span className="ios-label">Peso da crudo</span>
            <input className="ios-input num" inputMode="decimal" placeholder="0" value={f.raw_g} onChange={e => set({ raw_g: e.target.value.replace(/[^\d,.]/g, "") })} /><span className="ios-value">g</span></label>
          <label className="ios-row"><span className="ios-label">Peso da cotto</span>
            <input className="ios-input num" inputMode="decimal" placeholder="0" value={f.cooked_g} onChange={e => set({ cooked_g: e.target.value.replace(/[^\d,.]/g, "") })} /><span className="ios-value">g</span></label>
        </div>
        <div className="ios-group">
          <label className="ios-row"><span className="ios-label">Cucinato il</span>
            <input type="date" className="ios-input" value={f.cooked_on} max={todayIso()} onChange={e => set({ cooked_on: e.target.value })} /></label>
          <div className="ios-row"><span className="ios-label">Porzioni fatte{perPortion ? <small className="num">{perPortion} g cotti a porzione</small> : null}</span>
            <Stepper value={f.portions} onChange={v => set({ portions: v || 1 })} min={1} max={50} label="Porzioni" /></div>
        </div>
        <div className="ios-group">
          <label className="ios-row"><span className="ios-label">Cottura</span>
            <select className="ios-input ios-select" value={f.method || ""} onChange={e => set({ method: e.target.value || null })}>
              <option value="">Non indicata</option>
              {COOK_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
            </select></label>
        </div>
        <h3 className="ios-header">Note</h3>
        <textarea className="input ios-area" rows={3} maxLength={1000} value={f.notes} onChange={e => set({ notes: e.target.value })}
          placeholder="Es. pentola grande, 12 minuti, scolato bene" aria-label="Note" />
        {error && <div className="notice error" role="alert">{error}</div>}
        <div className="actions">
          {f.id && onDelete && <button type="button" className="btn secondary danger" disabled={busy} onClick={() => onDelete(f)}>Elimina</button>}
          <button type="submit" className="btn" style={{ flex: 1 }} disabled={busy || !valid}>Salva</button>
        </div>
      </form>
    </Sheet>
  );
}
