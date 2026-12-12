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

// Cuore della ricetta (Nave 12/12, "una carbonara con 2 uova in meno non è più una carbonara"):
// gli ingredienti che fanno il piatto restano in proporzione tra loro e si muovono solo con la porzione intera.
// Li sceglie chi scrive la ricetta (core: true; l'editor propone quelli nominati nel titolo, titleCore).
// Nel ricettario fit li hanno gli impasti (pancake, crêpes, muffin, dolci): lì le proporzioni fanno la ricetta.
// Senza cuore la ricetta si ricalibra liberamente come prima e il pannello dice cosa è cambiato di più.
export const CORE_PLAY = 0.25;
const stem = w => w.slice(0, 5);
const words = text => String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .split(/[^a-z]+/).filter(w => w.length > 3 && !["alla", "allo", "agli", "alle", "dello", "della", "delle", "degli", "senza", "fit", "light", "proteic", "proteica", "proteico", "leggera", "leggere", "leggeri", "fredda", "freddo"].includes(w));
export function titleCore(title, name) {
  const t = new Set(words(title).map(stem));
  return words(name).some(w => t.has(stem(w)));
}
const coreOf = (recipe, f, name) => (typeof f?.core === "boolean" ? f.core : Boolean(recipe.core?.includes(name)));

// Ingredienti con i valori: [{ name, grams, role, per100, qb }].
// Le ricette inserite a mano (recipeApi.js) portano già valori e ruolo di ogni alimento, presi dal catalogo.
export function ingredientsOf(recipe) {
  if (recipe.foods) {
    return recipe.foods.map(f => (f.grams > 0 && f.per100
      ? { name: f.name, grams: Number(f.grams), role: f.role || "carbs", per100: f.per100, keep: false, core: coreOf(recipe, f, f.name) }
      : { name: f.name, grams: null, role: "other", qb: true }));
  }
  return recipe.ing.map(([name, grams]) => {
    const f = foodOf(name);
    if (!f || f.qb || !grams) return { name, grams: null, role: "other", qb: true };
    return { name, grams, role: f.role, per100: f.per100, keep: Boolean(f.keep), core: coreOf(recipe, null, name) };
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
  // Il cuore del piatto è un solo "alimento" per il calcolo: la sua miscela si allarga o si stringe tutta insieme,
  // quindi uova, guanciale e pecorino restano nelle proporzioni della ricetta. Si ritoccano gli altri ingredienti.
  const coreList = real.filter(i => i.core && i.role !== "veg" && !i.keep);
  const coreBase = coreList.reduce((t, i) => t + i.grams, 0);
  const coreMix = coreList.length > 1 && coreBase > 0 ? (() => {
    const m = sum(coreList.map(i => amountOf(i.per100, i.grams)));
    const per100 = Object.fromEntries(KEYS.map(k => [k, (m[k] / coreBase) * 100]));
    return { name: "cuore", per100, role: "carbs", prefer: coreBase * scale, bounds: [coreBase * 0.5, coreBase * 1.8] };
  })() : null;
  const free = real.filter(i => !coreMix || !coreList.includes(i));
  const items = free.map(i => {
    const g = i.grams * scale;
    if (i.role === "veg") return { name: i.name, per100: i.per100, role: "veg", grams: Math.round(i.grams * clamp(scale, 1, 1.5)) };
    if (i.keep) return { name: i.name, per100: i.per100, role: i.role, grams: Math.round(i.grams * clamp(scale, 0.75, 1.5)), fixed: true };
    // Un solo ingrediente del cuore: si muove poco intorno alla porzione.
    if (i.core) return { name: i.name, per100: i.per100, role: i.role, prefer: g, bounds: [g * (1 - CORE_PLAY), g * (1 + CORE_PLAY)] };
    const hi = Math.min(g * 1.5, Math.max(capOf(i), i.grams));
    const bounds = ACCESSORY.has(i.role) ? [OPTIONAL.test(i.name) ? 0 : Math.min(g * 0.4, hi), hi] : [Math.min(g * 0.6, hi), hi];
    return { name: i.name, per100: i.per100, role: i.role, prefer: g, bounds };
  });
  // Grammature da cucina: i limiti del calcolo possono lasciare decimali, qui si arrotonda tutto.
  // composeMeal torna le righe nello stesso ordine degli alimenti (anche con due righe dello stesso alimento).
  const solved = composeMeal(coreMix ? [...items, coreMix] : items, target).rows;
  const grams = new Map(solved.slice(0, free.length).map((r, j) => [free[j], r.grams > 0.5 ? roundGrams(r.grams) : 0]));
  if (coreMix) {
    const factor = (solved.at(-1)?.grams || 0) / coreBase;
    for (const i of coreList) grams.set(i, roundGrams(i.grams * factor));
  }
  const rows = ings.map(i => (i.qb ? i : { ...i, base: i.grams, grams: grams.get(i), ...amountOf(i.per100, grams.get(i)) }));
  const total = sum(rows.filter(r => !r.qb));
  const diff = Object.fromEntries(KEYS.map(k => [k, total[k] - target[k]]));
  // Punteggio: scostamento dal pasto, più quanto la ricetta è stata stirata (a parità vince quella già della taglia giusta).
  // Quanto si è allontanata dalla ricetta: ingredienti principali tolti o cambiati di oltre un terzo rispetto alla porzione.
  const changed = rows.filter(r => !r.qb && !r.core && r.role !== "veg" && r.grams !== undefined)
    .filter(r => { const was = r.base * scale; return was > 0 && Math.abs(r.grams - was) / was > 0.34; })
    .map(r => ({ name: r.name, from: Math.round(r.base * scale), to: r.grams }));
  return { rows, total, diff, level: withinTolerance(diff) ? "ok" : "warn", scale, score: cost(diff) + 2 * Math.log(scale) ** 2,
    core: rows.filter(r => r.core && !r.qb).map(r => r.name), changed };
}

// Pasti per cui va bene una ricetta (Nave 12/12: i pancake vanno a colazione e come spuntino).
// recipe.meals se c'è (scelto da chi la scrive), altrimenti dal tipo di piatto.
export const MEALS = [["colazione", "Colazione"], ["spuntino", "Spuntino"], ["pranzo", "Pranzo"], ["cena", "Cena"]];
const MEALS_OF_CAT = { colazione: ["colazione"], spuntino: ["spuntino"], dolce: ["spuntino", "colazione"], primo: ["pranzo", "cena"], secondo: ["pranzo", "cena"], unico: ["pranzo", "cena"] };
export const recipeMeals = recipe => (recipe?.meals?.length ? recipe.meals : MEALS_OF_CAT[recipe?.cat] || []);
export const mealsFromCat = cat => MEALS_OF_CAT[cat] || [];

// Che pasto è, dal nome del pasto del piano.
export function mealKind(mealName = "") {
  const n = String(mealName).toLowerCase();
  if (/colazion/.test(n)) return "colazione";
  if (/spuntin|merend|snack|pre|post|intra/.test(n)) return "spuntino";
  if (/pranzo/.test(n)) return "pranzo";
  if (/cena/.test(n)) return "cena";
  return null;
}
export const fitsMealKind = (recipe, mealName) => { const k = mealKind(mealName); return !k || recipeMeals(recipe).includes(k); };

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
    .filter(r => fitsMealKind(r, mealName) && !avoidedIn(r, avoid).length)
    .map(recipe => ({ recipe, fit: fitRecipe(recipe, target) }))
    // La categoria più adatta al pasto pesa un po' (colazione prima del dolce a colazione).
    .sort((a, b) => rank(a, cats) - rank(b, cats))
    .slice(0, limit);
}

const rank = ({ recipe, fit }, cats) => fit.score + (cats ? 0.5 * Math.max(0, cats.indexOf(recipe.cat)) : 0);

// Ricerca libera su titolo, ingredienti e tag.
export function searchRecipes(q, recipes = RECIPES) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return recipes;
  return recipes.filter(r => {
    const hay = [r.title, r.tool, ...r.tags, ...r.ing.map(([n]) => n)].join(" ").toLowerCase();
    return words.every(w => hay.includes(w));
  });
}
