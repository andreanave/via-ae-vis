// Scelta dei pasti per meal prep e spesa: l'atleta decide quali pasti, quante porzioni e quali alimenti
// (tra le alternative del piano, con la quantità). Se non sceglie, valgono gli alimenti che mangia di solito
// (abitudini dal diario, Nave 12/12: "la prima riga della dieta ha poco senso") e solo in mancanza la prima opzione.
import { componentGrams } from "../substitution.js";
import { aisleOf, buyText, AISLES } from "./shopping.js";
import { planDays } from "./planDays.js";
import { foodKey, yieldInfo } from "./yields.js";
import { optionAvoided } from "./avoid.js";

const mealId = name => String(name || "").trim().toLowerCase();

/**
 * I pasti del periodo raggruppati per tipo di giorno: "Pranzo · giorno A" con i giorni in cui capita.
 * Ritorna [{ key, dayKey, meal, name, days: [iso], order }] nell'ordine della giornata.
 */
export function mealSlots(content, start, days) {
  const slots = new Map();
  for (const { day, dayType, meals } of planDays(content, start, days)) {
    meals.forEach((meal, order) => {
      const key = `${dayType?.key || ""}|${meal.key}`;
      const slot = slots.get(key) || { key, dayKey: dayType?.key || "", meal, name: meal.name, days: [], order };
      slot.days.push(day);
      slots.set(key, slot);
    });
  }
  const multi = new Set((content?.dayTypes || []).length > 1 ? [...slots.values()].map(s => s.dayKey) : []);
  return [...slots.values()]
    .map(s => ({ ...s, label: multi.size > 1 ? `${s.name} · giorno ${s.dayKey}` : s.name }))
    .sort((a, b) => a.order - b.order || a.dayKey.localeCompare(b.dayKey));
}

// Il gruppo con l'opzione scelta e la quantità (grammi cambiati dall'atleta, solo per opzioni di un alimento in grammi).
// avoid(nome) segna gli alimenti esclusi: senza scelta vale la prima opzione compatibile, un'opzione esclusa vale
// solo se l'atleta l'ha confermata (choice.allow[gruppo]). Se nessuna è compatibile il gruppo resta vuoto (blocked).
export function slotChoice(group, choice = {}, avoid = null) {
  const allowed = group.options.filter(o => !optionAvoided(o, avoid));
  const forced = Boolean(choice.allow?.[group.key]);
  const picked = group.options.find(o => o.key === choice.picks?.[group.key]);
  const option = picked && (forced || !optionAvoided(picked, avoid)) ? picked : allowed[0] || (forced ? group.options[0] : null);
  if (!option) return { option: null, components: [], editable: false, suggested: false, blocked: true, avoided: false };
  const grams = choice.grams?.[group.key];
  const single = option.components.length === 1 && componentGrams(option.components[0]) !== null;
  const components = option.components.map(c => (single && grams > 0 ? { ...c, qty: grams } : c));
  return { option, components, editable: single, suggested: option === (allowed[0] || group.options[0]), blocked: false,
    avoided: optionAvoided(option, avoid) };
}

// Alternative distribuite sulle singole porzioni (revisione 6/12, vocali): choice.split[gruppo] = { opzione: quante }.
// Le porzioni restanti vanno all'opzione scelta nella tendina. Tre pranzi con riso e due tocchi sulla pasta:
// un riso e due paste, ciascuno con la sua grammatura del piano.
export function splitPlan(group, choice = {}, count = 0, avoid = null) {
  const base = slotChoice(group, choice, avoid);
  if (!base.option) return [];
  const split = choice.split?.[group.key] || {};
  const out = [];
  let used = 0;
  for (const o of group.options) {
    if (o.key === base.option.key) continue;
    const n = Math.min(Math.max(0, Number(split[o.key]) || 0), count - used);
    if (n <= 0 || (optionAvoided(o, avoid) && !choice.allow?.[group.key])) continue;
    out.push({ option: o, count: n });
    used += n;
  }
  return [{ option: base.option, count: count - used }, ...out].filter(x => x.count > 0);
}

// Un tocco su un'alternativa: le passa una porzione presa da quella della tendina; se non ne restano, la azzera.
export function moveOne(group, choice = {}, count = 0, optionKey, avoid = null) {
  const base = slotChoice(group, choice, avoid);
  const split = { ...(choice.split?.[group.key] || {}) };
  if (!base.option || optionKey === base.option.key) { delete split[optionKey]; return {}; }
  const left = splitPlan(group, choice, count, avoid).find(x => x.option.key === base.option.key)?.count || 0;
  if (left > 0) split[optionKey] = (Number(split[optionKey]) || 0) + 1;
  else delete split[optionKey];
  return split;
}

// I giorni in cui conto il pasto: quelli del gruppo meno quelli tolti (choice.off), fino a choice.count.
export function activeDays(slot, choice = {}) {
  const off = new Set(choice?.off || []);
  return slot.days.filter(d => !off.has(d)).slice(0, Math.max(0, choice?.count || 0));
}

// Abitudini come scelte della tendina: per ogni riga l'opzione del piano scelta più spesso nel diario.
// habits: Map(gruppo -> valore di choices). Le sostituzioni libere (custom) e le opzioni da evitare non contano.
export function habitPicks(slot, habits = new Map(), avoid = null) {
  const out = {};
  for (const g of slot.meal.groups) {
    const v = habits.get(g.key);
    const o = typeof v === "string" ? g.options.find(x => x.key === v) : null;
    if (o && !optionAvoided(o, avoid)) out[g.key] = o.key;
  }
  return out;
}

// "Più varietà": le porzioni di ogni riga con più alternative si alternano tra le opzioni compatibili,
// partendo da quella della tendina (con 4 pranzi e riso/pasta/farro: 2 riso, 1 pasta, 1 farro).
export function varietySplit(slot, choice = {}, avoid = null) {
  const count = activeDays(slot, choice).length;
  const out = {};
  for (const g of slot.meal.groups) {
    const allowed = g.options.filter(o => !optionAvoided(o, avoid));
    const base = slotChoice(g, choice, avoid).option;
    if (!base || allowed.length < 2 || count < 2) continue;
    const order = [base, ...allowed.filter(o => !o.variantOf && o.key !== base.key && o.key !== base.variantOf)];
    const split = {};
    for (let i = 0; i < count; i++) {
      const o = order[i % order.length];
      if (o.key !== base.key) split[o.key] = (split[o.key] || 0) + 1;
    }
    out[g.key] = split;
  }
  return out;
}

// Selezione di partenza: i pasti indicati (o tutti) con una porzione per ogni giorno in cui capitano,
// con gli alimenti che l'atleta sceglie di solito.
export function defaultSelection(slots, onlyMeals = null, habits = null, avoid = null) {
  const only = onlyMeals ? new Set(onlyMeals.map(mealId)) : null;
  return Object.fromEntries(slots.map(s => [s.key, { count: !only || only.has(mealId(s.name)) ? s.days.length : 0,
    picks: habits ? habitPicks(s, habits, avoid) : {}, grams: {} }]));
}

// Le porzioni scelte, una per giorno (i primi N giorni dello slot), con gli alimenti scelti.
export function selectedPortions(slots, selection, avoid = null) {
  const out = [];
  for (const s of slots) {
    const choice = selection[s.key];
    const days = activeDays(s, choice);
    const count = days.length;
    // Per ogni riga, l'elenco delle opzioni porzione per porzione (prima quella della tendina, poi le alternative).
    const perGroup = s.meal.groups.map(g => {
      const plan = splitPlan(g, choice, count, avoid);
      const seq = plan.flatMap(x => Array(x.count).fill(x.option));
      return { g, seq, base: slotChoice(g, choice, avoid) };
    });
    for (let i = 0; i < count; i++) {
      out.push({ day: days[i], slot: s.key, mealKey: s.meal.key, mealName: s.name, order: s.order,
        components: perGroup.flatMap(({ g, seq, base }) => {
          const o = seq[i];
          if (!o || o.key === base.option?.key) return base.components;
          const grams = { ...(choice.grams || {}) };
          delete grams[g.key];
          return slotChoice(g, { ...choice, grams, picks: { ...(choice.picks || {}), [g.key]: o.key }, allow: { ...(choice.allow || {}), [g.key]: true } }, avoid).components;
        }),
        incomplete: perGroup.some(x => x.base.blocked) });
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order);
}

// Meal prep dalle porzioni: alimenti da cuocere (crudo totale e porzioni) e il resto da aggiungere al momento.
export function prepFromPortions(portions) {
  const items = new Map();
  const extras = new Map();
  for (const p of portions) {
    for (const c of p.components) {
      const grams = componentGrams(c);
      const info = grams ? yieldInfo(c.name) : null;
      if (!info) {
        const k = `${foodKey(c.name)}|${c.unit}`;
        const e = extras.get(k) || { name: c.name, unit: c.unit, qty: 0, size: c.size || null };
        e.qty += Number(c.qty) || 0;
        extras.set(k, e);
        continue;
      }
      const k = foodKey(c.name);
      const item = items.get(k) || { key: k, foodKey: k, name: c.name, method: null, fridgeDays: info.fridgeDays || 3,
        thaw: info.thaw || false, soak: info.soak || false, rawTotal: 0, cookedTotal: null, portions: [] };
      item.portions.push({ day: p.day, mealKey: p.mealKey, mealName: p.mealName, order: p.order, raw: grams });
      item.rawTotal += grams;
      items.set(k, item);
    }
  }
  return { items: [...items.values()], extras: [...extras.values()] };
}

// Spesa dalle porzioni (più gli integratori dei giorni, se richiesti): voci sommate per reparto.
export function shoppingFromPortions(portions, supplements = []) {
  const byId = new Map();
  const add = (name, qty, unit, size = null, aisle = null) => {
    if (!name || !(Number(qty) > 0)) return;
    const id = `${foodKey(name)}|${unit || ""}${size ? `:${size}` : ""}`;
    const e = byId.get(id) || { id, name, qty: 0, unit, size, aisle: aisle || aisleOf(name), uses: 0, each: new Set() };
    e.qty += Number(qty);
    e.uses += 1;
    e.each.add(Number(qty));
    byId.set(id, e);
  };
  for (const p of portions) for (const c of p.components) add(c.name, c.qty, c.unit, c.size || null);
  for (const s of supplements) if (s.dose) add(s.name, s.dose.qty, s.dose.unit, null, "integratori");
  const order = Object.fromEntries(AISLES.map(([k], i) => [k, i]));
  return [...byId.values()]
    .map(({ each, ...e }) => ({ ...e, text: buyText({ ...e, each }) }))
    .sort((a, b) => order[a.aisle] - order[b.aisle] || a.name.localeCompare(b.name, "it"));
}
