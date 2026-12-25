// Suggerimento in elenco (Nave 10/12): cercando o scansionando un alimento, l'app dice subito
// che macro porta e in quale pasto del piano conviene metterlo, senza dover aprire la voce.
// Il calcolo è quello di "Dove lo uso?" (whereToUse); qui lo si riassume in una riga.
import { ROLE_LABEL, slotRole } from "./foodRules.js";
import { namesToCheck, whereToUse } from "./whereToUse.js";
import { contentWords } from "./foodMatch.js";

export const per100 = f => ({ kcal: f.kcal, carbs_g: f.carbs_g, protein_g: f.protein_g, fat_g: f.fat_g });
const hasValues = f => [f.kcal, f.carbs_g, f.protein_g, f.fat_g].some(v => v !== null && v !== undefined);

// "Fonte di proteine", "Carboidrati", ... dal profilo dei macro (e dal nome per frutta e verdura).
export function roleOf(food) {
  if (!hasValues(food)) return null;
  return slotRole({ name: [food.name, food.brand].filter(Boolean).join(" "), per100: per100(food) });
}
export const ROLE_TAG = { protein: "Proteine", carbs: "Carboidrati", fat: "Grassi", fruit: "Frutta", veg: "Verdura", sweet: "Dolce" };
export const roleSentence = role => (role ? `Fonte di ${ROLE_LABEL[role]}` : "");

/**
 * Riassunto delle proposte di whereToUse: { role, ok: [pasti], best, warn: [pasti], free: [{ meal, group }] }.
 * best = la prima proposta entro tolleranza (pasti in ordine di giornata), con grammatura;
 * se nessuna è entro tolleranza, la prima con lo scostamento (best.level !== "ok").
 */
// Lo stesso alimento del piano, alla stessa grammatura: non è una sostituzione, è già lì.
const samePlanFood = (name, r) => {
  const have = new Set(contentWords(name));
  const want = contentWords(r.replaces);
  return want.length > 0 && want.every(w => have.has(w)) && r.grams === r.planGrams;
};

export function summarize(rows, role, name = "") {
  const fit = rows.filter(r => !r.free).map(r => (r.same || (name && samePlanFood(name, r)) ? { ...r, same: true } : r));
  const ok = fit.filter(r => r.level === "ok");
  return {
    role,
    ok: ok.map(r => r.mealName),
    best: ok[0] || fit[0] || null,
    warn: fit.filter(r => r.level !== "ok").map(r => r.mealName),
    free: rows.filter(r => r.free).map(r => ({ meal: r.mealName, group: r.groupLabel })),
  };
}

// Una riga di testo per l'elenco dei risultati.
export function hintText(s) {
  if (!s) return "";
  const list = names => (names.length > 3 ? `${names.slice(0, 3).join(", ")} e altri ${names.length - 3}` : names.join(", "));
  const swap = b => (b.same ? `${b.mealName}: è già nel tuo piano, ${b.planGrams} g` : `${b.mealName}: al posto di ${b.replaces} ${b.planGrams} g ne usi ${b.grams} g`);
  if (s.best?.level === "ok") {
    const others = s.ok.filter(m => m !== s.best.mealName);
    return swap(s.best) + (others.length ? ` · anche ${list(others)}` : "");
  }
  if (s.free.length) return `Fra la ${s.free[0].group.toLowerCase()}: ${list(s.free.map(f => f.meal))}`;
  if (s.best) return `${swap(s.best)}, con qualche scostamento sui macro`;
  return "Nel tuo piano non sostituisce nulla senza cambiare troppo i valori";
}

/** Calcola il riassunto per un alimento: reference(nome del piano) → { per100 } | null. */
export async function placeHint({ food, content, reference }) {
  if (!content || !hasValues(food)) return null;
  const item = { name: [food.name, food.brand].filter(Boolean).join(" "), per100: per100(food), basis: food.basis || "g" };
  const names = namesToCheck(content, item);
  const found = await Promise.all(names.map(n => reference(n).then(r => [n, r?.per100 || null]).catch(() => [n, null])));
  return summarize(whereToUse({ food: item, content, refs: Object.fromEntries(found) }), roleOf(food), item.name);
}
