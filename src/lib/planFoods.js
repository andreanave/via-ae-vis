// Gli alimenti del piano da cui partire in «Dove lo uso?», divisi per quello che portano (Nave 25/12).
// Fuori sale, spezie, acqua e simili: non si cambiano con altro, quindi non c'è niente da cercare.
import { slotRole } from "./foodRules.js";
import { foodNorm } from "./catalogSearch.js";
import { anyNutCream, nutQuery } from "./nutCreams.js";
import { noSwap } from "./substitution.js";
import { planSlots } from "./whereToUse.js";

const SEASONING = /^(sale|pepe|spezie|erbe|aromi|aceto|acqua|succo di limone|limone \(?succo|dolcificant|stevia|eritritolo|caffe|te|tisan\w*|infus\w*|origano|basilico|prezzemolo|rosmarino|salvia|timo|menta|cannella|curcuma|curry|paprika|peperoncino|zenzero|aglio|noce moscata|vaniglia|lievito|bicarbonato|brodo|senape|salsa di soia|dado)(?![a-z])/;
export const isSeasoning = name => noSwap(name) || SEASONING.test(foodNorm(name).trim());

const TABS = [["protein", "Proteine"], ["carbs", "Carboidrati"], ["fat", "Grassi"], ["fruit", "Frutta"], ["veg", "Verdura"]];

/** [{ key, label, foods: [{ name, query, any, meals }] }], solo i gruppi con almeno un alimento. */
export function planFoods(content) {
  const byRole = new Map(TABS.map(([k]) => [k, new Map()]));
  for (const s of planSlots(content)) {
    const name = s.component.name.trim();
    if (s.free || isSeasoning(name)) continue;
    const role = slotRole({ groupTitle: s.title, name });
    const foods = byRole.get(role === "sweet" ? "carbs" : role);
    const any = anyNutCream(name);
    const key = any ? "crema" : foodNorm(name);
    const f = foods.get(key) || { name: any ? nutQuery() : name, query: any ? nutQuery() : name, any, meals: [] };
    if (!f.meals.includes(s.meal.name)) f.meals.push(s.meal.name);
    foods.set(key, f);
  }
  return TABS.map(([key, label]) => ({ key, label, foods: [...byRole.get(key).values()] })).filter(g => g.foods.length);
}
