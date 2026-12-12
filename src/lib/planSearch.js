import { formatQty } from "./fiber/planDay.js";

// Ricerca al volo nel piano alimentare (Nave 10/12, dal menu): in quale pasto c'è un alimento e quanto,
// giorno per giorno. Le alternative del piano ("oppure") contano con la loro quantità.
export const fold = text => String(text || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

// content: piano (dayTypes → meals → groups → options → components). Restituisce righe
// { mealKey, mealName, name, qty, alt, days: ["A", "B"] }, una per pasto e alimento, al massimo `limit`.
export function searchPlan(content, query, limit = 12) {
  const q = fold(query);
  if (q.length < 2 || !content?.dayTypes) return [];
  const words = q.split(" ");
  const rows = new Map();
  for (const day of content.dayTypes) {
    for (const meal of day.meals || []) {
      for (const group of meal.groups || []) {
        (group.options || []).forEach((option, k) => {
          for (const c of option.components || []) {
            const name = fold(c.name);
            if (!words.every(w => name.includes(w))) continue;
            const qty = formatQty(c);
            const key = `${meal.key}|${name}|${qty}`;
            const row = rows.get(key) || { mealKey: meal.key, mealName: meal.name, name: c.name, qty, alt: k > 0, days: [] };
            if (!row.days.includes(day.key)) row.days.push(day.key);
            row.alt = row.alt && k > 0;
            rows.set(key, row);
          }
        });
      }
    }
  }
  // Prima i nomi che iniziano con la ricerca, poi gli alimenti principali, poi le alternative.
  const starts = r => (fold(r.name).startsWith(q) ? 0 : 1);
  return [...rows.values()].sort((a, b) => starts(a) - starts(b) || Number(a.alt) - Number(b.alt)).slice(0, limit);
}

// Pasti del piano che corrispondono alla ricerca per nome ("spuntino", "cena"), una riga per pasto.
export function searchMeals(content, query) {
  const q = fold(query);
  if (q.length < 2 || !content?.dayTypes) return [];
  const rows = new Map();
  for (const day of content.dayTypes) {
    for (const meal of day.meals || []) {
      if (!fold(meal.name).includes(q)) continue;
      const row = rows.get(meal.key) || { mealKey: meal.key, mealName: meal.name, days: [] };
      if (!row.days.includes(day.key)) row.days.push(day.key);
      rows.set(meal.key, row);
    }
  }
  return [...rows.values()];
}

// Integratori del piano per nome o prodotto (anche le alternative "oppure").
export function searchSupplements(content, query) {
  const q = fold(query);
  if (q.length < 2) return [];
  const words = q.split(" ");
  return (content?.supplements || []).filter(s => {
    const text = fold([s.name, s.product, ...(s.alternatives || []).map(a => a.product)].filter(Boolean).join(" "));
    return words.every(w => text.includes(w));
  }).map(s => ({ name: s.name, detail: [s.product, s.dose ? formatQty(s.dose) : ""].filter(Boolean).join(" · ") || s.raw || "" }));
}
