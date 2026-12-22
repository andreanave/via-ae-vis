// Quali ricette vede l'atleta secondo le regole del suo coach (Nave 21/12). Le regole valgono sul ricettario di base
// dell'app: le ricette del coach, quelle che ha approvato e quelle scritte dall'atleta restano sempre.
import { excludedWord, practice } from "../practice.js";
import { fitRecipe } from "./fit.js";

// null = si vede; altrimenti il motivo, in parole (lo legge il coach nel suo ricettario).
export function hiddenReason(recipe, { target = null, fit = null, rules = practice().nutrition } = {}) {
  if (recipe.row) return null;
  if (!rules.baseRecipes) return "ricettario di base spento";
  if (rules.hiddenRecipes.includes(recipe.key)) return "tolta da te";
  if (rules.excluded.length) {
    const word = recipe.ing.map(([n]) => excludedWord(n, rules.excluded)).find(Boolean) || excludedWord(recipe.title, rules.excluded);
    if (word) return `contiene ${word}`;
  }
  const limits = [["recipeMaxKcal", "kcal", 1, "kcal"], ["recipeMaxCarbs", "carbs_g", 1, "carboidrati"], ["recipeMaxFat", "fat_g", 1, "grassi"], ["recipeMinProtein", "protein_g", -1, "proteine"]]
    .filter(([k]) => rules[k]);
  if (!limits.length && !(rules.recipesFitOnly && target)) return null;
  const f = fit || fitRecipe(recipe, target);
  for (const [k, macro, sign, label] of limits) {
    if (sign * (Math.round(f.total[macro]) - rules[k]) > 0) return sign > 0 ? `troppi ${label}`.replace("troppi kcal", "troppe kcal") : `poche ${label}`;
  }
  if (rules.recipesFitOnly && target && f.level !== "ok") return "non centra il pasto";
  return null;
}
export const visibleRecipes = (recipes, opts) => recipes.filter(r => !hiddenReason(r, opts));
