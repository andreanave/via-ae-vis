// Scelta dei pasti per meal prep e spesa: l'atleta decide quali pasti, quante porzioni e quali alimenti
// (tra le alternative del piano, con la quantità). Se non sceglie, vale la prima riga della dieta.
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

// Selezione di partenza: i pasti indicati (o tutti) con una porzione per ogni giorno in cui capitano.
export function defaultSelection(slots, onlyMeals = null) {
  const only = onlyMeals ? new Set(onlyMeals.map(mealId)) : null;
  return Object.fromEntries(slots.map(s => [s.key, { count: !only || only.has(mealId(s.name)) ? s.days.length : 0, picks: {}, grams: {} }]));
}

// Le porzioni scelte, una per giorno (i primi N giorni dello slot), con gli alimenti scelti.
export function selectedPortions(slots, selection, avoid = null) {
  const out = [];
  for (const s of slots) {
    const choice = selection[s.key];
    const count = Math.min(choice?.count || 0, s.days.length);
    for (let i = 0; i < count; i++) {
      out.push({ day: s.days[i], slot: s.key, mealKey: s.meal.key, mealName: s.name, order: s.order,
        components: s.meal.groups.flatMap(g => slotChoice(g, choice, avoid).components),
        incomplete: s.meal.groups.some(g => slotChoice(g, choice, avoid).blocked) });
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
