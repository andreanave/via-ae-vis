import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { EQUIPMENT_GROUPS, usedByCatalog } from "../../lib/gymEquipment.js";
import "../../styles/contenuti-1212.css";

// Attrezzatura di una palestra o di una home gym (Nave 12/12): righe iOS con la spunta, a gruppi,
// "Tutto" per gruppo. Accanto a ogni voce quanti esercizi del catalogo la usano.
export default function GymEquipment({ value, onChange, catalog = [], kind = "palestra" }) {
  const used = useMemo(() => usedByCatalog(catalog), [catalog]);
  const [onlyUsed, setOnlyUsed] = useState(false);
  const toggle = id => { const next = new Set(value); if (next.has(id)) next.delete(id); else next.add(id); onChange(next); };
  const setGroup = (items, on) => { const next = new Set(value); for (const [id] of items) { if (on) next.add(id); else next.delete(id); } onChange(next); };
  const all = EQUIPMENT_GROUPS.flatMap(g => g.items.map(([id]) => id));

  return (
    <div className="gym-eq">
      <p className="muted gym-intro">
        {kind === "casa"
          ? "Segna cosa ha l'atleta a casa: di solito poche cose (manubri, elastici, una panca). Gli esercizi che chiedono altro si nascondono."
          : "Segna cosa c'è in palestra: con i cavi regolabili si fanno tutti gli esercizi ai cavi, con la macchina dell'hack squat l'hack squat."}
      </p>
      <div className="gym-eq-tools">
        <span className="num muted">{value.size} di {all.length}</span>
        <button type="button" className="btn link" onClick={() => onChange(value.size === all.length ? new Set() : new Set(all))}>
          {value.size === all.length ? "Togli tutto" : "Segna tutto"}
        </button>
      </div>
      <ul className="ios-group">
        <li className="ios-row">
          <label className="ios-label" htmlFor="gym-eq-only">Solo quelli che usa il catalogo</label>
          <input id="gym-eq-only" type="checkbox" role="switch" className="ios-switch" checked={onlyUsed} onChange={e => setOnlyUsed(e.target.checked)} />
        </li>
      </ul>
      {EQUIPMENT_GROUPS.map(g => {
        const items = g.items.filter(([id]) => !onlyUsed || used.has(id) || value.has(id));
        if (!items.length) return null;
        const full = items.every(([id]) => value.has(id));
        return (
          <div key={g.name}>
            <div className="gym-eq-head">
              <h3 className="ios-header">{g.name}</h3>
              <button type="button" className="btn link" onClick={() => setGroup(items, !full)}>{full ? "Nessuno" : "Tutti"}</button>
            </div>
            <ul className="ios-group">
              {items.map(([id, label]) => (
                <li key={id}>
                  <button type="button" className="ios-row" aria-pressed={value.has(id)} onClick={() => toggle(id)}>
                    <span className={`ios-tick${value.has(id) ? " on" : ""}`} aria-hidden="true">{value.has(id) && <Check size={14} strokeWidth={3} />}</span>
                    <span className="ios-label">{label}</span>
                    {used.get(id) > 0 && <span className="ios-value num">{used.get(id)} {used.get(id) === 1 ? "esercizio" : "esercizi"}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
