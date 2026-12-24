// Valori di riferimento di un alimento scritto nel piano: la voce del catalogo che gli somiglia di più.
// Usato dalla sostituzione e dalla ricalibrazione del pasto. Cache per sessione.
import { getFoodLite, searchFoods } from "./foodApi.js";
import { matchFood } from "./foodMatch.js";
import { sourceRank } from "./foodRules.js";
import { swapGrams } from "./substitution.js";
import { typicalValues } from "./foodTypical.js";

export const per100Of = f => ({ kcal: f.kcal, carbs_g: f.carbs_g, protein_g: f.protein_g, fat_g: f.fat_g });

const refCache = new Map();

export async function withCategory(food) {
  const full = await getFoodLite(food.id).catch(() => null);
  return { food, category: full?.category || "", per100: per100Of(food) };
}

export function reference(name) {
  if (!refCache.has(name)) {
    refCache.set(name, (async () => {
      const [first] = await matchFood(name, q => searchFoods(q, 10));
      // A parità di nome vale la gerarchia delle fonti: etichetta e produttore prima delle tabelle,
      // e fra le tabelle prima il CREA (è quella su cui lavorano i nutrizionisti italiani).
      const ranked = [...(first?.candidates || [])].sort((a, b) =>
        (b.score - a.score > 0.05 ? 1 : a.score - b.score > 0.05 ? -1 : 0) || sourceRank(a.food.source) - sourceRank(b.food.source));
      const top = ranked[0];
      // Abbinamento troppo incerto (es. "petto di tacchino" → "pollo, petto"): meglio farlo scegliere all'atleta.
      if (!top || top.score < 0.6 || top.food.kcal === null) return null;
      return withCategory(top.food);
    })().catch(() => null));
  }
  return refCache.get(name);
}

// Valori di un alimento del piano, con una stima se il catalogo non lo riconosce (Nave 24/12): prima i valori tipici
// dell'alimento generico (la crema di frutta secca), poi le altre scelte dello stesso gruppo sono equivalenti per il nutrizionista, quindi 60 g di questo valgono quanto 50 g dell'altra.
export async function referenceOrEqual(name, grams, equals = []) {
  const own = await reference(name);
  if (own) return own;
  const typical = typicalValues(name);
  if (typical) return { food: { id: null, name: typical.name, source: null }, category: "", per100: typical.per100, estimated: true };
  if (!(grams > 0)) return null;
  for (const c of equals) {
    const ref = await reference(c.name);
    const g = swapGrams(c);
    if (!ref || !g) continue;
    const per100 = Object.fromEntries(Object.entries(ref.per100).map(([k, v]) => [k, v === null || v === undefined ? null : Math.round((v * g * 10) / grams) / 10]));
    return { food: { id: null, name, source: null }, category: "", per100, estimated: true };
  }
  return null;
}

// L'atleta ha scelto a mano la voce giusta per un alimento del piano: vale per il resto della sessione.
export const setReference = (name, ref) => refCache.set(name, Promise.resolve(ref));
