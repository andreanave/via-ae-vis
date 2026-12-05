import { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { formatQty } from "../../lib/fiber/planDay.js";
import { shortDay } from "../../lib/kitchen/planDays.js";
import { slotChoice } from "../../lib/kitchen/selection.js";
import { weeklyMenu } from "../../lib/kitchen/weeklyMenu.js";
import { stepGrams } from "../../lib/substitution.js";
import Stepper from "../../ui/Stepper.jsx";

const optionLabel = o => o.components.map(c => c.name).join(" + ");
const optionQty = o => o.components.map(formatQty).filter(Boolean).join(" + ");

// Scelta dei pasti per meal prep e spesa. Per ogni pasto: quante porzioni (0 = non lo conto) e, aprendolo,
// l'alimento di ogni riga dal menu a tendina con la quantità. La prima riga della dieta è la proposta.
export default function MealPicker({ content, start, days, slots, selection, onChange }) {
  const [open, setOpen] = useState(null);
  const set = (key, patch) => onChange({ ...selection, [key]: { ...selection[key], ...patch } });
  const setPick = (slot, group, optionKey) => {
    const cur = selection[slot.key];
    const grams = { ...cur.grams };
    delete grams[group.key];
    set(slot.key, { picks: { ...cur.picks, [group.key]: optionKey }, grams });
  };
  const setGrams = (slot, group, value) => set(slot.key, { grams: { ...selection[slot.key].grams, [group.key]: value } });
  // "Meno alimenti": per ogni riga sceglie l'alternativa che ripete gli alimenti già usati (spesa più corta).
  const fewer = () => {
    const picks = weeklyMenu(content, { start, days });
    const next = {};
    for (const s of slots) next[s.key] = { ...selection[s.key], grams: {}, picks: Object.fromEntries(s.meal.groups.map(g => [g.key, picks.get(g.key) || g.options[0]?.key])) };
    onChange(next);
  };
  const reset = () => onChange(Object.fromEntries(slots.map(s => [s.key, { ...selection[s.key], picks: {}, grams: {} }])));

  return (
    <div className="mp">
      <div className="mp-tools">
        <button type="button" className="chip" onClick={fewer}><Sparkles size={14} strokeWidth={2} aria-hidden="true" />Meno alimenti</button>
        <button type="button" className="chip" onClick={reset}>Prima riga della dieta</button>
      </div>
      <div className="ios-group">
        {slots.map(s => {
          const choice = selection[s.key] || { count: 0, picks: {}, grams: {} };
          const isOpen = open === s.key && choice.count > 0;
          const summary = s.meal.groups.map(g => slotChoice(g, choice).components.map(c => c.name).join(" + ")).join(", ");
          return (
            <div key={s.key} className={`mp-slot${choice.count ? "" : " off"}`}>
              <div className="mp-head">
                <button type="button" className="mp-title" aria-expanded={isOpen} disabled={!choice.count} onClick={() => setOpen(isOpen ? null : s.key)}>
                  <strong>{s.label}</strong>
                  <small>{choice.count ? summary : `Non lo conto · capita ${s.days.length} ${s.days.length === 1 ? "volta" : "volte"}`}</small>
                  {choice.count > 0 && <span className="mp-edit">{isOpen ? "Chiudi" : "Scegli alimenti"}<ChevronDown size={14} strokeWidth={2} aria-hidden="true" className={isOpen ? "up" : ""} /></span>}
                </button>
                <Stepper value={choice.count} onChange={v => set(s.key, { count: v })} min={0} max={s.days.length} label={`Porzioni di ${s.label}`} />
              </div>
              {isOpen && (
                <div className="mp-foods">
                  <small className="muted">{choice.count === s.days.length ? "Tutti i giorni" : "Per"}: {s.days.slice(0, choice.count).map(shortDay).join(", ")}</small>
                  {s.meal.groups.map(g => {
                    const c = slotChoice(g, choice);
                    const grams = c.editable ? Number(c.components[0].qty) : null;
                    return (
                      <div key={g.key} className="mp-food">
                        {g.options.length > 1 ? (
                          <label className="mp-select">
                            <select value={c.option.key} onChange={e => setPick(s, g, e.target.value)} aria-label={`Alimento al posto di ${optionLabel(g.options[0])}`}>
                              {g.options.map((o, i) => <option key={o.key} value={o.key}>{optionLabel(o)} · {optionQty(o)}{i === 0 ? " (suggerito)" : ""}</option>)}
                            </select>
                            <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
                          </label>
                        ) : <span className="mp-fixed">{optionLabel(c.option)}</span>}
                        {c.editable
                          ? <Stepper value={grams} onChange={v => setGrams(s, g, v)} min={5} max={2000} suffix=" g" label={`Grammi di ${c.components[0].name}`}
                              stepFn={dir => stepGrams(grams, dir)} />
                          : <span className="qty num">{optionQty({ components: c.components })}</span>}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
