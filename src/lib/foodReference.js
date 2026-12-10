// Valori di riferimento di un alimento scritto nel piano: la voce del catalogo che gli somiglia di più.
// Usato dalla sostituzione e dalla ricalibrazione del pasto. Cache per sessione.
import { getFoodLite, searchFoods } from "./foodApi.js";
import { matchFood } from "./foodMatch.js";
import { sourceRank } from "./foodRules.js";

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

// L'atleta ha scelto a mano la voce giusta per un alimento del piano: vale per il resto della sessione.
export const setReference = (name, ref) => refCache.set(name, Promise.resolve(ref));
