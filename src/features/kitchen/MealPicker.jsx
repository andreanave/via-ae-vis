import { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { formatQty } from "../../lib/fiber/planDay.js";
import { shortDay } from "../../lib/kitchen/planDays.js";
import { moveOne, slotChoice, splitPlan } from "../../lib/kitchen/selection.js";
import { avoidSummary, optionAvoided } from "../../lib/kitchen/avoid.js";
import { weeklyMenu } from "../../lib/kitchen/weeklyMenu.js";
import Stepper from "../../ui/Stepper.jsx";

const optionLabel = o => o.components.map(c => c.name).join(" + ");
const optionQty = o => o.components.map(formatQty).filter(Boolean).join(" + ");

// Scelta dei pasti per meal prep e spesa. Per ogni pasto: quante porzioni (0 = non lo conto) e, aprendolo,
// l'alimento di ogni riga dal menu a tendina con la quantità. La prima riga della dieta è la proposta.
export default function MealPicker({ content, start, days, slots, selection, onChange, avoid = null }) {
  const [open, setOpen] = useState(null);
  const [allOpen, setAllOpen] = useState(null); // riga di cui mostrare anche le alternative non usate
  const set = (key, patch) => onChange({ ...selection, [key]: { ...selection[key], ...patch } });
  const setPick = (slot, group, optionKey) => {
    const cur = selection[slot.key];
    const grams = { ...cur.grams };
    delete grams[group.key];
    const split = { ...(cur.split || {}) };
    delete split[group.key];
    set(slot.key, { picks: { ...cur.picks, [group.key]: optionKey }, grams, split });
  };
  // Un tocco su un'alternativa: una porzione passa a quella (tre risi -> un riso e due paste con due tocchi).
  const moveTo = (slot, group, optionKey) => {
    const cur = selection[slot.key];
    set(slot.key, { split: { ...(cur.split || {}), [group.key]: moveOne(group, cur, cur.count, optionKey, avoid) } });
  };
  // Nessuna alternativa compatibile: l'atleta decide esplicitamente di includere comunque la riga del piano.
  const allowGroup = (slot, group) => set(slot.key, { allow: { ...selection[slot.key].allow, [group.key]: true } });
  const setGrams = (slot, group, value) => set(slot.key, { grams: { ...selection[slot.key].grams, [group.key]: value } });
  // "Meno alimenti": per ogni riga sceglie l'alternativa che ripete gli alimenti già usati (spesa più corta).
  const fewer = () => {
    const picks = weeklyMenu(content, { start, days, avoid: avoid || undefined });
    const next = {};
    for (const s of slots) next[s.key] = { ...selection[s.key], grams: {}, split: {}, picks: Object.fromEntries(s.meal.groups.filter(g => picks.has(g.key)).map(g => [g.key, picks.get(g.key)])) };
    onChange(next);
  };
  const reset = () => onChange(Object.fromEntries(slots.map(s => [s.key, { ...selection[s.key], picks: {}, grams: {}, allow: {}, split: {} }])));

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
                  {s.meal.groups.filter(g => g.options.length > 1 || slotChoice(g, choice, avoid).blocked).map(g => {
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
                    // Una riga sola: la tendina con l'alimento; i grammi del piano si cambiano solo se serve.
                    return (
                      <div key={g.key} className="mp-food compact">
                        <label className="mp-select">
                          <select value={c.option.key} onChange={e => setPick(s, g, e.target.value)} aria-label={`Alimento al posto di ${optionLabel(g.options[0])}`}>
                            {g.options.map((o, i) => {
                              const bad = optionAvoided(o, avoid);
                              return <option key={o.key} value={o.key} disabled={bad && !forced}>{optionLabel(o)}{bad ? " (da evitare)" : i === 0 ? " (dieta)" : ""}</option>;
                            })}
                          </select>
                          <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
                        </label>
                        {c.editable ? (
                          <label className="mp-grams">
                            <input type="number" inputMode="numeric" min={5} max={2000} step={5} value={grams} aria-label={`Grammi di ${c.components[0].name}`}
                              onChange={e => { const v = Number(e.target.value); if (v > 0) setGrams(s, g, v); }} />
                            <span>g</span>
                          </label>
                        ) : <span className="qty num">{optionQty({ components: c.components })}</span>}
                        {choice.count > 1 && (() => {
                          const plan = splitPlan(g, choice, choice.count, avoid);
                          const n = key => plan.find(x => x.option.key === key)?.count || 0;
                          // Prima le alternative che stai usando, poi le altre solo se le chiedi:
                          // una fila di "0×" riempiva lo schermo senza dire niente (Nave, 7/12).
                          const usable = g.options.filter(o => forced || !optionAvoided(o, avoid));
                          const used = usable.filter(o => n(o.key) > 0);
                          const rest = usable.filter(o => !n(o.key));
                          const all = allOpen === `${s.key}:${g.key}`;
                          const shown = all ? [...used, ...rest] : used;
                          return (
                            <div className="mp-split" role="group" aria-label="Porzioni per alimento: tocca un'alternativa per passarle una porzione">
                              <p className="mp-split-head"><span>Come dividi le {choice.count} porzioni</span></p>
                              {shown.map(o => (
                                <button key={o.key} type="button" className={`chip${n(o.key) ? " on" : " off"}`} aria-pressed={n(o.key) > 0} onClick={() => moveTo(s, g, o.key)}>
                                  {n(o.key) > 0 && <span className="num">{n(o.key)}×</span>} {optionLabel(o)} <small className="num">{optionQty(o)}</small>
                                </button>
                              ))}
                              {rest.length > 0 && (
                                <button type="button" className="chip mp-more" aria-expanded={all} onClick={() => setAllOpen(all ? null : `${s.key}:${g.key}`)}>
                                  {all ? "Mostra solo quelle che uso" : `Altre ${rest.length} alternative`}
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                  {(() => {
                    // Righe senza alternative (verdura, olio...): una riga di riepilogo invece di una riga ciascuna.
                    const fixed = s.meal.groups.filter(g => g.options.length === 1 && !slotChoice(g, choice, avoid).blocked).map(g => slotChoice(g, choice, avoid));
                    return fixed.length > 0 && <p className="mp-fixed-line">Sempre: {fixed.map(c => `${c.components.map(x => x.name).join(" + ")} ${optionQty({ components: c.components })}`).join(" · ")}</p>;
                  })()}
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
