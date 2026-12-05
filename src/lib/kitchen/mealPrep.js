// Meal prep: cucinare in una volta gli alimenti di più giorni e sapere quanto pesa da cotto ogni porzione.
import { componentGrams } from "../substitution.js";
import { chosenComponents, planDays, addDays } from "./planDays.js";
import { foodKey, kitchenRound, yieldFor } from "./yields.js";

const mealId = name => String(name || "").trim().toLowerCase();

// Pasti che di solito si preparano in anticipo: quelli con almeno un alimento da cuocere.
export function cookableMeals(content) {
  const names = new Map();
  for (const d of content?.dayTypes || []) {
    for (const m of d.meals) {
      const cook = m.groups.some(g => g.options.some(o => o.components.some(c => componentGrams(c) && yieldFor(c.name))));
      const prev = names.get(mealId(m.name));
      names.set(mealId(m.name), { name: m.name, cook: Boolean(prev?.cook || cook) });
    }
  }
  return [...names.values()];
}

/**
 * Cosa cuocere per i pasti scelti nei giorni scelti.
 * meals: nomi dei pasti (es. ["Pranzo", "Cena"]); picks/habits: Map gruppo → scelta; personal: righe di food_yields;
 * methods: { foodKey: metodo } scelto dall'atleta. Ritorna { items, extras }:
 * items = alimenti da cuocere con le porzioni; extras = il resto dei pasti (da portare o aggiungere a crudo).
 */
export function buildPrep({ content, start, days, meals, picks = new Map(), habits = new Map(), personal = [], methods = {}, avoid = null }) {
  const wanted = new Set(meals.map(mealId));
  const items = new Map();
  const extras = new Map();
  for (const { day, meals: dayMeals } of planDays(content, start, days)) {
    for (const meal of dayMeals) {
      if (!wanted.has(mealId(meal.name))) continue;
      for (const group of meal.groups) {
        const chosen = chosenComponents(group, picks, habits, avoid);
        for (const c of chosen.components) {
          const grams = componentGrams(c);
          const y = grams ? yieldFor(c.name, methods[foodKey(c.name)], personal) : null;
          if (!y) {
            const k = `${foodKey(c.name)}|${c.unit}`;
            const e = extras.get(k) || { name: c.name, unit: c.unit, qty: 0, size: c.size || null };
            e.qty += Number(c.qty) || 0;
            extras.set(k, e);
            continue;
          }
          const k = `${foodKey(c.name)}|${y.method}`;
          const item = items.get(k) || { key: k, foodKey: foodKey(c.name), name: c.name, method: y.method, methods: y.methods,
            factor: y.factor, source: y.source, fridgeDays: y.fridgeDays, thaw: y.thaw, soak: y.soak, rawTotal: 0, cookedTotal: null, portions: [] };
          item.portions.push({ day, mealKey: meal.key, mealName: meal.name, order: dayMeals.indexOf(meal), raw: grams });
          item.rawTotal += grams;
          items.set(k, item);
        }
      }
    }
  }
  return { items: [...items.values()], extras: [...extras.values()] };
}

// Peso da cotto di una porzione: si divide il cotto totale pesato dall'atleta in proporzione al crudo.
// Finché il cotto non è pesato non c'è un numero (niente stime: richiesta di Nave del 5/12).
export function portionCooked(item, portion) {
  if (item.cookedTotal > 0 && item.rawTotal > 0) return kitchenRound((portion.raw / item.rawTotal) * item.cookedTotal);
  return null;
}

// Resa effettiva di un alimento della prep (pesata o stimata).
export const itemFactor = item => (item.cookedTotal > 0 && item.rawTotal > 0 ? item.cookedTotal / item.rawTotal : item.factor);

// Le porzioni di una prep per un pasto di un giorno: [{ name, raw, cooked }].
export function portionsFor(prep, day, mealKey) {
  const out = [];
  for (const item of prep?.items || []) {
    for (const p of item.portions) {
      if (p.day === day && p.mealKey === mealKey) out.push({ name: item.name, raw: p.raw, cooked: portionCooked(item, p), weighed: item.cookedTotal > 0 });
    }
  }
  return out;
}

// Stato della prep: porzioni mangiate (dal diario), rimaste, e quelle che conviene congelare.
// cookedOn: giorno in cui si è cucinato. logs: meal_logs del periodo.
export function prepStatus(prep, logs = [], today) {
  const eaten = new Set(logs.filter(l => l.kind === "meal" && l.status === "done").map(l => `${l.day}|${l.item_key}`));
  const meals = new Map();
  for (const item of prep?.items || []) {
    for (const p of item.portions) {
      const k = `${p.day}|${p.mealKey}`;
      const m = meals.get(k) || { day: p.day, mealKey: p.mealKey, mealName: p.mealName, order: p.order ?? 0, foods: [], freeze: false };
      const limit = addDays(prep.cooked_on || prep.start_day, item.fridgeDays || 3);
      m.foods.push({ name: item.name, raw: p.raw, cooked: portionCooked(item, p) });
      if (p.day > limit) m.freeze = true;
      meals.set(k, m);
    }
  }
  const list = [...meals.values()].sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order)
    .map(m => ({ ...m, eaten: eaten.has(`${m.day}|${m.mealKey}`), past: today ? m.day < today : false }));
  const left = list.filter(m => !m.eaten && !m.past);
  return { meals: list, total: list.length, left: left.length, freeze: left.filter(m => m.freeze), last: list[list.length - 1]?.day || null };
}

// Testo dei contenitori: "Mer · Pranzo: Riso basmati 250 g cotto, Petto di pollo 105 g cotto".
export const containerLabel = m => m.foods.map(f => (f.cooked ? `${f.name} ${f.cooked} g` : `${f.name} ${f.raw} g crudo`)).join(", ");
