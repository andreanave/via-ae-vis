// Menu settimanale che massimizza la frequenza degli alimenti (vocale 30/11): a parità di piano,
// sceglie per ogni gruppo l'opzione con gli alimenti che tornano più spesso nella settimana,
// così la spesa ha meno voci e si cucina in quantità. Le scelte fatte a mano (picks) restano.
import { foodKey } from "./yields.js";
import { planDays } from "./planDays.js";

const namesOf = option => [...new Set((option?.components || []).map(c => foodKey(c.name)).filter(Boolean))];

// Gruppi della settimana con quante volte compaiono (un gruppo del giorno A torna in ogni giorno A).
export function weekGroups(content, start, days = 7) {
  const out = new Map();
  for (const { meals } of planDays(content, start, days)) {
    for (const meal of meals) for (const group of meal.groups) {
      const e = out.get(group.key) || { group, meal: meal.name, times: 0 };
      e.times += 1;
      out.set(group.key, e);
    }
  }
  return [...out.values()];
}

/**
 * picks: Map(gruppo → opzione scelta a mano). avoid(name) → true per alimenti da evitare (intolleranze).
 * Ritorna Map(gruppo → chiave dell'opzione). I gruppi con una sola opzione non cambiano.
 */
export function weeklyMenu(content, { start, days = 7, picks = new Map(), habits = new Map(), avoid = () => false } = {}) {
  const groups = weekGroups(content, start, days).filter(g => g.group.options?.length);
  // Le opzioni con un alimento escluso non si propongono mai: se nessuna va bene il gruppo resta senza scelta.
  const allowed = g => g.group.options.filter(o => !(o.components || []).some(c => avoid(c.name)));
  const choice = new Map();
  for (const g of groups) {
    const manual = picks.get(g.group.key);
    const habit = habits.get(g.group.key);
    const first = allowed(g).find(o => o.key === manual) || allowed(g).find(o => o.key === habit) || allowed(g)[0];
    if (first) choice.set(g.group.key, first.key);
  }
  // Ricerca locale: per ogni gruppo libero, l'opzione i cui alimenti sono già i più usati dalle altre scelte.
  for (let round = 0; round < 4; round++) {
    let changed = false;
    for (const g of groups) {
      if (picks.has(g.group.key) || allowed(g).length < 2) continue;
      const freq = new Map();
      for (const h of groups) {
        if (h === g) continue;
        const opt = h.group.options.find(o => o.key === choice.get(h.group.key));
        for (const n of namesOf(opt)) freq.set(n, (freq.get(n) || 0) + h.times);
      }
      const score = o => namesOf(o).reduce((s, n) => s + (freq.get(n) || 0), 0) / Math.max(1, namesOf(o).length);
      const current = g.group.options.find(o => o.key === choice.get(g.group.key));
      if (!current) continue;
      // Le gemelle dell'olio (tidyPlan.js) si scelgono solo a mano.
      const best = allowed(g).filter(o => !o.variantOf).reduce((a, b) => (score(b) > score(a) + 1e-9 ? b : a), current);
      if (best.key !== current.key) { choice.set(g.group.key, best.key); changed = true; }
    }
    if (!changed) break;
  }
  return choice;
}

// Quanti alimenti diversi servono con queste scelte (per mostrare il guadagno).
export function distinctFoods(content, choice, { start, days = 7 } = {}) {
  const set = new Set();
  for (const g of weekGroups(content, start, days)) {
    const opt = g.group.options.find(o => o.key === choice.get(g.group.key)) || g.group.options[0];
    namesOf(opt).forEach(n => set.add(n));
  }
  return set.size;
}
