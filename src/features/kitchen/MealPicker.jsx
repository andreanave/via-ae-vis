import { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { formatQty } from "../../lib/fiber/planDay.js";
import { shortDay } from "../../lib/kitchen/planDays.js";
import { slotChoice } from "../../lib/kitchen/selection.js";
import { avoidSummary, optionAvoided } from "../../lib/kitchen/avoid.js";
import { weeklyMenu } from "../../lib/kitchen/weeklyMenu.js";
import { stepGrams } from "../../lib/substitution.js";
import Stepper from "../../ui/Stepper.jsx";

const optionLabel = o => o.components.map(c => c.name).join(" + ");
const optionQty = o => o.components.map(formatQty).filter(Boolean).join(" + ");

// Scelta dei pasti per meal prep e spesa. Per ogni pasto: quante porzioni (0 = non lo conto) e, aprendolo,
// l'alimento di ogni riga dal menu a tendina con la quantità. La prima riga della dieta è la proposta.
export default function MealPicker({ content, start, days, slots, selection, onChange, avoid = null }) {
  const [open, setOpen] = useState(null);
  const set = (key, patch) => onChange({ ...selection, [key]: { ...selection[key], ...patch } });
  const setPick = (slot, group, optionKey) => {
    const cur = selection[slot.key];
    const grams = { ...cur.grams };
    delete grams[group.key];
    set(slot.key, { picks: { ...cur.picks, [group.key]: optionKey }, grams });
  };
  // Nessuna alternativa compatibile: l'atleta decide esplicitamente di includere comunque la riga del piano.
  const allowGroup = (slot, group) => set(slot.key, { allow: { ...selection[slot.key].allow, [group.key]: true } });
  const setGrams = (slot, group, value) => set(slot.key, { grams: { ...selection[slot.key].grams, [group.key]: value } });
  // "Meno alimenti": per ogni riga sceglie l'alternativa che ripete gli alimenti già usati (spesa più corta).
  const fewer = () => {
    const picks = weeklyMenu(content, { start, days, avoid: avoid || undefined });
    const next = {};
    for (const s of slots) next[s.key] = { ...selection[s.key], grams: {}, picks: Object.fromEntries(s.meal.groups.filter(g => picks.has(g.key)).map(g => [g.key, picks.get(g.key)])) };
    onChange(next);
  };
  const reset = () => onChange(Object.fromEntries(slots.map(s => [s.key, { ...selection[s.key], picks: {}, grams: {}, allow: {} }])));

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
          const summary = s.meal.groups.map(g => { const c = slotChoice(g, choice, avoid); return c.blocked ? "nessuna alternativa compatibile" : c.components.map(x => x.name).join(" + "); }).join(", ");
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
                    const c = slotChoice(g, choice, avoid);
                    const grams = c.editable ? Number(c.components[0].qty) : null;
                    const forced = Boolean(choice.allow?.[g.key]);
                    if (c.blocked) {
                      return (
                        <div key={g.key} className="mp-food mp-blocked" role="group" aria-label={`Riga ${optionLabel(g.options[0])}`}>
                          <span className="mp-fixed"><strong>Nessuna alternativa compatibile</strong>
                            <small>Tutte le opzioni di questa riga hanno alimenti che eviti. Non la metto in lista.</small></span>
                          <button type="button" className="btn ghost sm" onClick={() => allowGroup(s, g)}>Includi comunque</button>
                        </div>
                      );
                    }
                    return (
                      <div key={g.key} className="mp-food">
                        {g.options.length > 1 ? (
                          <label className="mp-select">
                            <select value={c.option.key} onChange={e => setPick(s, g, e.target.value)} aria-label={`Alimento al posto di ${optionLabel(g.options[0])}`}>
                              {g.options.map((o, i) => {
                                const bad = optionAvoided(o, avoid);
                                return <option key={o.key} value={o.key} disabled={bad && !forced}>{optionLabel(o)} · {optionQty(o)}{bad ? " (da evitare)" : i === 0 ? " (suggerito)" : ""}</option>;
                              })}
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

// Sopra il picker: cosa evito e perché, oppure che non sono riuscito a leggerlo (non è "nessuna esclusione").
export function AvoidNote({ k }) {
  if (k.dietUnknown) return <p className="notice" role="status">Non riesco a leggere intolleranze e allergie: controlla gli alimenti prima di usare la lista.</p>;
  if (!k.avoid) return null;
  return <p className="hint">Evito gli alimenti con {avoidSummary(k.diet)}, come indicato da chi ti segue. Controlla sempre le etichette: la lista non è una garanzia per le allergie.</p>;
}
