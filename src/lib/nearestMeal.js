import { toMinutes } from "./dayPlan.js";

// Pasto "dell'ora" da mettere in cima a Nutrizione (Nave 10/12, come nell'app del suo riferimento):
// quello appena iniziato (fino a un'ora dopo il suo orario) se non l'hai già segnato, altrimenti il prossimo.
// items: voci di buildDay; nowMin: minuti dalla mezzanotte. Restituisce { item, when: "now" | "next", in } o null.
export const NOW_WINDOW = 60;
export function nearestMeal(items, nowMin) {
  const meals = (items || [])
    .filter(i => i.kind === "meal" && !i.skipped && !(i.logged && i.done) && Number.isFinite(toMinutes(i.time)))
    .sort((a, b) => toMinutes(a.time) - toMinutes(b.time));
  const current = [...meals].reverse().find(i => toMinutes(i.time) <= nowMin && nowMin - toMinutes(i.time) <= NOW_WINDOW);
  if (current) return { item: current, when: "now", in: 0 };
  const next = meals.find(i => toMinutes(i.time) > nowMin);
  return next ? { item: next, when: "next", in: toMinutes(next.time) - nowMin } : null;
}

// "tra 25 min", "tra 1 h 10 min".
export function inLabel(min) {
  if (min < 60) return `tra ${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return `tra ${h} h${m ? ` ${m} min` : ""}`;
}

const KEY = "app.meal-now-first";
export const readMealNowFirst = (storage = globalThis.localStorage) => { try { return storage.getItem(KEY) !== "0"; } catch { return true; } };
export const writeMealNowFirst = (on, storage = globalThis.localStorage) => { try { storage.setItem(KEY, on ? "1" : "0"); } catch { /* */ } };
