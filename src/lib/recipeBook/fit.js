// Ricette del ricettario ricalibrate sul pasto del piano: stesso motore di "Componi il pasto" (mealRecalc.js).
// 1) la ricetta si scala tutta insieme verso le calorie del pasto;
// 2) poi le grammature si ritoccano per centrare carboidrati, proteine e grassi, restando un piatto riconoscibile:
//    gli ingredienti principali si muovono fra il 60% e il 160% della dose scalata, condimenti e dolci possono anche sparire,
//    la verdura resta alla sua porzione (al massimo un po' di più se il pasto è grande), latte e bevande restano fissi.
// Lo scostamento che resta si mostra, non si nasconde.
import { amountOf, composeMeal, cost, withinTolerance } from "../mealRecalc.js";
import { roundGrams } from "../substitution.js";
import { foodOf } from "./foods.js";
import { RECIPES } from "./recipes.js";

const KEYS = ["carbs_g", "protein_g", "fat_g", "kcal"];
const ACCESSORY = new Set(["fat", "sweet"]);
// Condimenti che possono anche sparire; gli altri grassi e dolci (avocado, feta, cioccolato...) fanno il piatto: restano almeno al 40%.
const OPTIONAL = /olio|miele|marmellata/;
// Tetti da piatto vero, a prescindere dal target: niente 3 banane in un gelato o 60 g di proteine in polvere.
// Per condimenti e dolci il tetto è sui grammi di grasso (30) o di zuccheri (40) che portano, non sul peso:
// 40 g d'olio sono tanti, 80 g di latte di cocco light no.
function capOf(i) {
  if (/proteine|whey/i.test(i.name)) return 40;
  if (i.role === "fruit") return 250;
  if (i.role === "fat") return 3000 / Math.max(Number(i.per100?.fat_g) || 0, 1);
  if (i.role === "sweet") return 4000 / Math.max(Number(i.per100?.carbs_g) || 0, 1);
  return Infinity;
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const zero = () => ({ carbs_g: 0, protein_g: 0, fat_g: 0, kcal: 0 });
const sum = rows => rows.reduce((s, r) => Object.fromEntries(KEYS.map(k => [k, s[k] + (r[k] || 0)])), zero());

// Ingredienti con i valori: [{ name, grams, role, per100, qb }].
// Le ricette inserite a mano (recipeApi.js) portano già valori e ruolo di ogni alimento, presi dal catalogo.
export function ingredientsOf(recipe) {
  if (recipe.foods) {
    return recipe.foods.map(f => (f.grams > 0 && f.per100
      ? { name: f.name, grams: Number(f.grams), role: f.role || "carbs", per100: f.per100, keep: false }
      : { name: f.name, grams: null, role: "other", qb: true }));
  }
  return recipe.ing.map(([name, grams]) => {
    const f = foodOf(name);
    if (!f || f.qb || !grams) return { name, grams: null, role: "other", qb: true };
    return { name, grams, role: f.role, per100: f.per100, keep: Boolean(f.keep) };
  });
}

// Valori della porzione base, come scritta nella ricetta.
export function baseMacros(recipe) {
  return sum(ingredientsOf(recipe).filter(i => !i.qb).map(i => amountOf(i.per100, i.grams)));
}

// Target del pasto dal piano (valori stampati nel PDF Fiber), null se il pasto non li ha.
export function mealTargetOf(meal) {
  const m = meal?.printed || meal?.macros;
  if (!m || !Number(m.kcal)) return null;
  return { carbs_g: Number(m.carbs) || 0, protein_g: Number(m.protein) || 0, fat_g: Number(m.fat) || 0, kcal: Number(m.kcal) || 0 };
}

/**
 * Ricetta sul target del pasto. Senza target torna la porzione base.
 * Torna { rows: [{ name, grams, role, qb, ...valori }], total, diff, level: "ok" | "warn" | null, scale, score }.
 */
export function fitRecipe(recipe, target) {
  const ings = ingredientsOf(recipe);
  const real = ings.filter(i => !i.qb);
  if (!target || !real.length) {
    const rows = ings.map(i => (i.qb ? i : { ...i, ...amountOf(i.per100, i.grams) }));
    return { rows, total: sum(real.map(i => amountOf(i.per100, i.grams))), diff: null, level: null, scale: 1, score: 0 };
  }
  const base = baseMacros(recipe);
  // Una ricetta si allarga o si stringe al massimo di poco meno del doppio: oltre, è un altro piatto.
  const scale = base.kcal > 0 ? clamp(target.kcal / base.kcal, 0.5, 1.8) : 1;
  const items = real.map(i => {
    const g = i.grams * scale;
    if (i.role === "veg") return { name: i.name, per100: i.per100, role: "veg", grams: Math.round(i.grams * clamp(scale, 1, 1.5)) };
    if (i.keep) return { name: i.name, per100: i.per100, role: i.role, grams: Math.round(i.grams * clamp(scale, 0.75, 1.5)), fixed: true };
    const hi = Math.min(g * 1.5, Math.max(capOf(i), i.grams));
    const bounds = ACCESSORY.has(i.role) ? [OPTIONAL.test(i.name) ? 0 : Math.min(g * 0.4, hi), hi] : [Math.min(g * 0.6, hi), hi];
    return { name: i.name, per100: i.per100, role: i.role, prefer: g, bounds };
  });
  // Grammature da cucina: i limiti del calcolo possono lasciare decimali, qui si arrotonda tutto.
  // composeMeal torna le righe nello stesso ordine degli alimenti (anche con due righe dello stesso alimento).
  const grams = new Map(composeMeal(items, target).rows.map((r, j) => [real[j], r.grams > 0.5 ? roundGrams(r.grams) : 0]));
  const rows = ings.map(i => (i.qb ? i : { ...i, grams: grams.get(i), ...amountOf(i.per100, grams.get(i)) }));
  const total = sum(rows.filter(r => !r.qb));
  const diff = Object.fromEntries(KEYS.map(k => [k, total[k] - target[k]]));
  // Punteggio: scostamento dal pasto, più quanto la ricetta è stata stirata (a parità vince quella già della taglia giusta).
  return { rows, total, diff, level: withinTolerance(diff) ? "ok" : "warn", scale, score: cost(diff) + 2 * Math.log(scale) ** 2 };
}

// Categorie che hanno senso per un pasto del piano, dalla più adatta.
export function categoriesFor(mealName = "") {
  const n = mealName.toLowerCase();
  if (/colazion/.test(n)) return ["colazione", "dolce", "spuntino"];
  if (/spuntin|merend|snack|pre|post|intra/.test(n)) return ["spuntino", "dolce", "colazione"];
  if (/pranzo|cena/.test(n)) return ["unico", "primo", "secondo"];
  return null;
}

// Ingredienti della ricetta da evitare per l'atleta (intolleranze, allergie segnate dal nutrizionista).
export const avoidedIn = (recipe, avoid) => (avoid ? recipe.ing.map(([n]) => n).filter(n => avoid(n)) : []);

/**
 * Ricette per un pasto: solo le categorie adatte, senza ingredienti da evitare, dalla più vicina al target.
 * Torna [{ recipe, fit }].
 */
export function suggestFor({ target, mealName, avoid = null, limit = 3, recipes = RECIPES }) {
  const cats = categoriesFor(mealName);
  return recipes
    .filter(r => (!cats || cats.includes(r.cat)) && !avoidedIn(r, avoid).length)
    .map(recipe => ({ recipe, fit: fitRecipe(recipe, target) }))
    // La categoria più adatta al pasto pesa un po' (colazione prima del dolce a colazione).
    .sort((a, b) => rank(a, cats) - rank(b, cats))
    .slice(0, limit);
}

const rank = ({ recipe, fit }, cats) => fit.score + (cats ? 0.5 * cats.indexOf(recipe.cat) : 0);

// Ricerca libera su titolo, ingredienti e tag.
export function searchRecipes(q, recipes = RECIPES) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return recipes;
  return recipes.filter(r => {
    const hay = [r.title, r.tool, ...r.tags, ...r.ing.map(([n]) => n)].join(" ").toLowerCase();
    return words.every(w => hay.includes(w));
  });
}
