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

// Schermate dell'app che corrispondono alla ricerca (nome o descrizione).
export function searchPages(sections, query) {
  const q = fold(query);
  if (!q) return [];
  return sections.flatMap(s => s.pages.map(p => ({ ...p, section: s.label })))
    .filter(p => fold(`${p.label} ${p.hint || ""} ${p.section}`).includes(q))
    .filter((p, i, all) => all.findIndex(x => x.to === p.to) === i);
}
