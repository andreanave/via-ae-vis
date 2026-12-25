// Opzioni di scambio di un alimento del piano, usate dal pannello «Sostituisci» e dalle risposte di «Chiedi»:
// stesso macronutriente principale, sensate in quel pasto, con il verdetto di foodRules.
import { searchFoods } from "./foodApi.js";
import { scoreCandidate } from "./foodMatch.js";
import { per100Of } from "./foodReference.js";
import { equivalentGrams, macroDelta, macroDistance, suggestionQueries } from "./substitution.js";
import { anchorMacro, judgeSwap, slotRole } from "./foodRules.js";

export const foodLabel = f => [f.name, f.brand].filter(Boolean).join(" · ");

// Primo risultato sensato (crudo, nome vicino) per una parola dei suggerimenti.
const sugCache = new Map();
export function bestFor(q) {
  if (!sugCache.has(q)) {
    sugCache.set(q, searchFoods(q, 8).then(rows => {
      const ranked = (rows || []).filter(r => r.kcal !== null).map(r => ({ r, s: scoreCandidate(q, r) })).sort((a, b) => b.s - a.s);
      return ranked[0]?.s >= 0.5 ? ranked[0].r : null;
    }).catch(() => null));
  }
  return sugCache.get(q);
}

// Ruolo del gruppo del piano: decide il macro da tenere uguale e quali alimenti possono entrare.
export const swapRole = (ref, { groupTitle, name }) => slotRole({ groupTitle, name, per100: ref.per100 });

// slot: { grams, groupTitle, name, mealName } dell'alimento del piano; ref = i suoi valori (foodReference.js).
export function swapOption(ref, f, slot) {
  const role = swapRole(ref, slot);
  const anchor = anchorMacro(role);
  const eq = equivalentGrams(ref.per100, slot.grams, per100Of(f), anchor);
  if (!eq) return { food: null };
  const delta = macroDelta(ref.per100, slot.grams, per100Of(f), eq.grams);
  const judge = judgeSwap({ original: ref.per100, grams: slot.grams, replacement: per100Of(f), newGrams: eq.grams, anchor,
    ctx: { role, mealName: slot.mealName, originalName: slot.name, candidateName: [f.name, f.brand].filter(Boolean).join(" "), candidateLiquid: f.basis === "ml" } });
  return { food: f, grams: eq.grams, by: eq.by, delta, judge, role };
}

// Suggerimenti: stesso ruolo nel pasto, sensati in quel pasto, macro entro tolleranza. Il resto non si propone.
// keep: quali tenere; chi sa compensare nel resto del pasto può volere anche quelli con gli altri macro fuori tolleranza.
export async function suggestSwaps(ref, slot, keep = o => o.judge.ok) {
  const rows = await Promise.all(suggestionQueries(ref.per100, ref.category, slot.name, slot.mealName, swapRole(ref, slot)).map(bestFor));
  const seen = new Set([ref.food.id]);
  return rows.filter(f => f && !seen.has(f.id) && seen.add(f.id))
    .map(f => swapOption(ref, f, slot)).filter(o => o.food && keep(o))
    .sort((a, b) => (a.judge.level === b.judge.level ? 0 : a.judge.level === "ok" ? -1 : 1)
      || macroDistance(ref.per100, per100Of(a.food)) - macroDistance(ref.per100, per100Of(b.food)));
}
