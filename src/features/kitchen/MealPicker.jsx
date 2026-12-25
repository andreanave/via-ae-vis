import { Fragment, useState } from "react";
import { Check, ChevronDown, ChevronRight, History, RotateCcw, Shuffle, SlidersHorizontal, Sparkles } from "lucide-react";
import Menu from "../../ui/Menu.jsx";
import { formatQty } from "../../lib/fiber/planDay.js";
import { mainOptions } from "../../lib/fiber/tidyPlan.js";
import { shortDay } from "../../lib/kitchen/planDays.js";
import { activeDays, habitPicks, moveOne, slotChoice, splitPlan, varietySplit } from "../../lib/kitchen/selection.js";
import { avoidSummary, optionAvoided } from "../../lib/kitchen/avoid.js";
import { weeklyMenu } from "../../lib/kitchen/weeklyMenu.js";
import NumberField from "../../ui/NumberField.jsx";
import "../../styles/ritocchi-2512.css";

const optionLabel = o => o.components.map(c => c.name).join(" + ");
const optionQty = o => o.components.map(formatQty).filter(Boolean).join(" + ");

// Scelta dei pasti per meal prep e spesa: prima quali pasti (chip), poi per ognuno i giorni e, aprendolo,
// l'alimento di ogni riga dal menu a tendina con la quantità. La proposta è quello che l'atleta mangia di solito
// (diario); dal menu: meno alimenti (spesa corta), più varietà (alternative a rotazione), oppure si riparte dal piano.
export default function MealPicker({ content, start, days, slots, selection, onChange, avoid = null, habits = null, title = "Quali pasti", note = null, compact = false }) {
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
  const usual = () => onChange(Object.fromEntries(slots.map(s => [s.key, { ...selection[s.key], picks: habitPicks(s, habits || new Map(), avoid), grams: {}, allow: {}, split: {} }])));
  const variety = () => onChange(Object.fromEntries(slots.map(s => [s.key, { ...selection[s.key], grams: {}, split: varietySplit(s, selection[s.key], avoid) }])));
  const hasHabits = Boolean(habits?.size) && slots.some(s => Object.keys(habitPicks(s, habits, avoid)).length);


  // Pasti raggruppati per nome (Pranzo del giorno A e del giorno B insieme): prima scegli quali cucinare,
  // poi vedi solo quelli, una riga per gruppo di giorni (Nave 10/12: la lista di tutti i pasti con 0 era troppo confusa).
  const meals = [];
  for (const s of slots) {
    const id = s.name.trim().toLowerCase();
    let m = meals.find(x => x.id === id);
    if (!m) { m = { id, name: s.name, slots: [] }; meals.push(m); }
    m.slots.push(s);
    m.slots.sort((a, b) => a.days[0].localeCompare(b.days[0]));
  }
  const countOf = m => m.slots.reduce((n, s) => n + Math.min(selection[s.key]?.count || 0, s.days.length), 0);
  const toggleMeal = m => {
    const on = countOf(m) > 0;
    const next = { ...selection };
    for (const s of m.slots) next[s.key] = { ...(selection[s.key] || { picks: {}, grams: {} }), count: on ? 0 : s.days.length, off: [] };
    onChange(next);
  };
  const toggleDay = (s, day) => {
    const choice = selection[s.key];
    const active = new Set(activeDays(s, choice));
    if (active.has(day)) active.delete(day); else active.add(day);
    set(s.key, { count: active.size, off: s.days.filter(d => !active.has(d)) });
  };
  const chosen = meals.filter(m => countOf(m) > 0);
  // Nella spesa (compact) giorni e alimenti stanno chiusi: la proposta va quasi sempre bene. Se però una riga non ha
  // alternative compatibili con quello che eviti, si apre da sola: non deve passare inosservata.
  const blocked = compact && slots.some(s => (selection[s.key]?.count || 0) > 0 && s.meal.groups.some(g => slotChoice(g, selection[s.key], avoid).blocked));
  const Wrap = compact && chosen.length ? "details" : Fragment;

  return (
    <div className="mp">
      <div className="mp-bar">
        <h3 className="ios-header">{title}</h3>
        {chosen.length > 0 && (
          <Menu label="Scelta degli alimenti" icon={SlidersHorizontal} buttonClass="icon-btn mp-menu" items={[
            ...(hasHabits ? [{ label: "Come mangi di solito", hint: "Gli alimenti che scegli più spesso nel diario", icon: History, onSelect: usual }] : []),
            { label: "Meno alimenti", hint: "Ripete gli stessi alimenti: spesa più corta", icon: Sparkles, onSelect: fewer },
            { label: "Più varietà", hint: "Alterna le alternative del piano nei giorni", icon: Shuffle, onSelect: variety },
            { label: "Azzera le scelte", hint: "Riparte dall'ordine scritto nel piano", icon: RotateCcw, onSelect: reset },
          ]} />
        )}
      </div>
      {note}
      <div className="ios-group mp-meals" role="group" aria-label={title}>
        {meals.map(m => {
          const n = countOf(m);
          const all = m.slots.reduce((t, s) => t + s.days.length, 0);
          return (
            <button key={m.id} type="button" className="ios-row mp-meal" aria-pressed={n > 0} onClick={() => toggleMeal(m)}>
              <span className={`mp-check${n > 0 ? " on" : ""}`} aria-hidden="true">{n > 0 && <Check size={14} strokeWidth={3} />}</span>
              <span className="ios-label">{m.name}</span>
              <span className="ios-value num">{n > 0 ? `${n} ${n === 1 ? "porzione" : "porzioni"}` : `${all} nel periodo`}</span>
            </button>
          );
        })}
      </div>
      {chosen.length === 0 && <p className="mp-empty">Tocca i pasti che vuoi preparare.</p>}
      <Wrap {...(Wrap === "details" && { className: "mp-more-box", open: blocked || undefined })}>
      {Wrap === "details" && <summary><span>Giorni e alimenti<small>Proposti dal tuo piano, cambiali se vuoi</small></span><ChevronDown size={18} strokeWidth={2} aria-hidden="true" /></summary>}
      {chosen.map(m => (
        <section key={m.id} aria-label={m.name}>
          <div className="mp-meal-head"><h4>{m.name}</h4><span className="num">{countOf(m)} {countOf(m) === 1 ? "porzione" : "porzioni"}</span></div>
          <div className="ios-group">
            {m.slots.filter(s => (selection[s.key]?.count || 0) > 0 || m.slots.length > 1).map(s => {
              const choice = selection[s.key] || { count: 0, picks: {}, grams: {} };
              const days = activeDays(s, choice);
              const isOpen = open === s.key;
              const summary = choice.count ? s.meal.groups.map(g => { const c = slotChoice(g, choice, avoid); return c.blocked ? "nessuna alternativa compatibile" : c.components.map(x => x.name).join(" + "); }).join(", ") : "Nessun giorno";
              return (
                <div key={s.key} className={`mp-slot${choice.count ? "" : " off"}`}>
                  <button type="button" className="mp-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.key)}>
                    <span className="ios-label"><strong>{(choice.count ? days : s.days).map(shortDay).join(" · ")}</strong><small>{summary}</small></span>
                    <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className={`ios-chevron${isOpen ? " down" : ""}`} />
                  </button>
                  {isOpen && (
                    <div className="mp-foods">
                      {s.days.length > 1 && (
                        <div className="mp-days" role="group" aria-label={`Giorni di ${m.name}`}>
                          <small className="mp-days-label">Quali giorni</small>
                          {s.days.map(d => (
                            <button key={d} type="button" className="mp-day" aria-pressed={days.includes(d)} aria-label={shortDay(d)} onClick={() => toggleDay(s, d)}>
                              <small>{shortDay(d).split(" ")[0]}</small><span className="num">{shortDay(d).split(" ")[1]}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {choice.count > 0 && (<>

                  {s.meal.groups.filter(g => mainOptions(g).length > 1 || slotChoice(g, choice, avoid).blocked).map(g => {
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
                            {g.options.filter(o => !o.variantOf || o.key === c.option.key).map(o => {
                              const bad = optionAvoided(o, avoid);
                              return <option key={o.key} value={o.key} disabled={bad && !forced}>{optionLabel(o)}{bad ? " (da evitare)" : habits?.get(g.key) === o.key ? " (di solito)" : ""}</option>;
                            })}
                          </select>
                          <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
                        </label>
                        {c.editable ? (
                          <label className="mp-grams">
                            <NumberField className="num" max={2000} value={grams} aria-label={`Grammi di ${c.components[0].name}`}
                              onChange={v => { if (v > 0) setGrams(s, g, v); }} />
                            <span>g</span>
                          </label>
                        ) : <span className="qty num">{optionQty({ components: c.components })}</span>}
                        {choice.count > 1 && (() => {
                          const plan = splitPlan(g, choice, choice.count, avoid);
                          const n = key => plan.find(x => x.option.key === key)?.count || 0;
                          // Prima le alternative che stai usando, poi le altre solo se le chiedi:
                          // una fila di "0×" riempiva lo schermo senza dire niente (Nave, 7/12).
                          const usable = g.options.filter(o => !o.variantOf || n(o.key) > 0).filter(o => forced || !optionAvoided(o, avoid));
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
                    const fixed = s.meal.groups.filter(g => mainOptions(g).length === 1 && !slotChoice(g, choice, avoid).blocked).map(g => slotChoice(g, choice, avoid));
                    return fixed.length > 0 && <p className="mp-fixed-line">Sempre: {fixed.map(c => `${c.components.map(x => x.name).join(" + ")} ${optionQty({ components: c.components })}`).join(" · ")}</p>;
                  })()}
                                      </>)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
      </Wrap>
    </div>
  );
}

// Sopra il picker: cosa evito e perché, oppure che non sono riuscito a leggerlo (non è "nessuna esclusione").
export function AvoidNote({ k }) {
  if (k.dietUnknown) return <p className="notice" role="status">Non riesco a leggere intolleranze e allergie: controlla gli alimenti prima di usare la lista.</p>;
  if (!k.avoid) return null;
  return <p className="hint">Evito gli alimenti con {avoidSummary(k.diet)}, come indicato da chi ti segue. Controlla sempre le etichette: la lista non è una garanzia per le allergie.</p>;
}
