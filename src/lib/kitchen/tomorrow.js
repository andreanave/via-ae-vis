// "Stasera per domani" ripensato (Nave 11/12): niente elenco del piano ripetuto, solo le cose che vanno fatte
// davvero la sera prima, e solo quando servono. Le mostra la Home, dalle 17, dentro "Da fare oggi".
//  - freezer: porzioni del meal prep di domani che oltre i giorni di frigo erano da congelare;
//  - soak: legumi secchi del piano di domani da mettere in ammollo (se non sono già cotti nel meal prep).
// Niente "se li hai surgelati" generico e niente "da cucinare": quello è il piano, l'atleta lo vede già.
import { componentGrams } from "../substitution.js";
import { addDays, chosenComponents, planDays } from "./planDays.js";
import { yieldFor } from "./yields.js";

const mealPhrase = names => {
  const list = names.map(n => n.toLowerCase());
  return list.length > 1 ? `${list.slice(0, -1).join(", ")} e ${list.at(-1)}` : list[0];
};

/**
 * Cose da fare stasera per il giorno `day` (di solito domani).
 * Ritorna [{ id, kind: "freezer" | "soak", title, detail }], vuoto se non c'è niente da fare.
 */
export function tomorrowTasks({ content, day, picks = new Map(), habits = new Map(), personal = [], preps = [], avoid = null }) {
  const tasks = [];
  const [info] = content ? planDays(content, day, 1) : [];
  const meals = info?.meals || [];
  const order = new Map(meals.map((m, i) => [m.key, i]));

  // Porzioni pronte di domani, per pasto, e quali stanno in freezer.
  const fromPrep = new Map(); // mealKey -> { name, foods: Set, frozen: bool }
  for (const prep of preps) {
    for (const item of prep?.items || []) {
      const limit = addDays(prep.cooked_on || prep.start_day, item.fridgeDays || 3);
      for (const p of item.portions || []) {
        if (p.day !== day) continue;
        const m = fromPrep.get(p.mealKey) || { name: p.mealName || p.mealKey, foods: new Set(), frozen: false };
        m.foods.add(item.name);
        if (p.day > limit) m.frozen = true;
        fromPrep.set(p.mealKey, m);
      }
    }
  }
  const frozen = [...fromPrep.entries()].filter(([, m]) => m.frozen)
    .sort(([a], [b]) => (order.get(a) ?? 99) - (order.get(b) ?? 99)).map(([, m]) => m);
  if (frozen.length) {
    tasks.push({ id: `freezer:${day}`, kind: "freezer", title: "Sposta dal freezer al frigo",
      detail: `Le porzioni del meal prep per ${mealPhrase(frozen.map(m => m.name))} di domani: in frigo si scongelano entro domani.` });
  }

  // Legumi secchi da mettere in ammollo.
  const soak = [];
  for (const meal of meals) {
    const ready = fromPrep.get(meal.key)?.foods || new Set();
    for (const g of meal.groups) {
      for (const c of chosenComponents(g, picks, habits, avoid).components) {
        if (ready.has(c.name) || !yieldFor(c.name, null, personal)?.soak) continue;
        const grams = componentGrams(c);
        soak.push(`${c.name}${grams ? ` ${grams} g` : ""} per ${meal.name.toLowerCase()}`);
      }
    }
  }
  if (soak.length) {
    tasks.push({ id: `soak:${day}`, kind: "soak", title: "Metti in ammollo i legumi",
      detail: `${soak.join(", ")}: 12 ore in acqua fredda, domani si cuociono.` });
  }
  return tasks;
}
