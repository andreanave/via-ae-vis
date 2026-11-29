// Sostituzione di un alimento del piano con un altro del catalogo, a parità del macronutriente principale.
// Valori del catalogo sempre per 100 g (o 100 ml).

const n = v => (v === null || v === undefined || v === "" ? null : Number(v));

// Grammi di un componente del piano (null se è in pezzi, porzioni ecc.).
export const componentGrams = c => (c && (c.unit === "g" || c.unit === "ml") && Number(c.qty) > 0 ? Number(c.qty) : null);

// Macronutriente che porta più energia: è quello da tenere uguale nello scambio.
// Sotto le 40 kcal per 100 g (verdure, ortaggi) si scambia a peso uguale.
export function mainMacro(per100) {
  const kcal = n(per100?.kcal);
  if (kcal !== null && kcal < 40) return "weight";
  const share = { carbs_g: 4 * (n(per100?.carbs_g) ?? 0), protein_g: 4 * (n(per100?.protein_g) ?? 0), fat_g: 9 * (n(per100?.fat_g) ?? 0) };
  const [key, value] = Object.entries(share).sort((a, b) => b[1] - a[1])[0];
  return value > 0 ? key : "weight";
}

export const MACRO_LABEL = { carbs_g: "carboidrati", protein_g: "proteine", fat_g: "grassi", weight: "peso" };

// Arrotonda come si pesa in cucina: al grammo sotto i 20 g, a 5 g sopra.
export const roundGrams = g => (g < 20 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5);

// Grammi del nuovo alimento che danno lo stesso macronutriente principale dell'originale.
// null se il nuovo alimento ne ha troppo poco per essere uno scambio sensato.
export function equivalentGrams(original, grams, replacement) {
  const by = mainMacro(original);
  if (by === "weight") return { grams: roundGrams(grams), by };
  const have = n(original?.[by]), per = n(replacement?.[by]);
  if (have === null || per === null || per < 1) return null;
  const g = (grams * have) / per;
  if (!(g > 0) || g > 2000) return null;
  return { grams: roundGrams(g), by };
}

// Macro di una quantità.
export function portion(per100, grams) {
  const out = {};
  for (const k of ["kcal", "carbs_g", "protein_g", "fat_g"]) {
    const v = n(per100?.[k]);
    out[k] = v === null ? null : (v * grams) / 100;
  }
  return out;
}

// Differenza fra il nuovo alimento e l'originale.
export function macroDelta(original, grams, replacement, newGrams) {
  const a = portion(original, grams), b = portion(replacement, newGrams);
  const out = {};
  for (const k of Object.keys(a)) out[k] = a[k] === null || b[k] === null ? null : b[k] - a[k];
  return out;
}

// Macro del pasto (stampati sul piano) aggiornati con le sostituzioni: printed { kcal, carbs, protein, fat }.
export function mealMacros(printed, swaps) {
  const map = { kcal: "kcal", carbs: "carbs_g", protein: "protein_g", fat: "fat_g" };
  const out = {};
  let changed = false;
  for (const [k, key] of Object.entries(map)) {
    const base = n(printed?.[k]);
    if (base === null) { out[k] = null; continue; }
    let v = base;
    for (const s of swaps) {
      const d = macroDelta(s.replaces.per100, s.replaces.grams, s.per100, s.grams)[key];
      if (d !== null) { v += d; changed = true; }
    }
    out[k] = Math.max(0, Math.round(v));
  }
  return { ...out, changed };
}

// Alimenti comuni da proporre come scambio, per macronutriente principale o per gruppo.
const SUGGEST = {
  carbs_g: ["pasta di semola", "riso", "pane di tipo 0", "pane integrale", "patate", "farro", "orzo perlato", "cous cous",
    "fiocchi di avena", "gallette di riso", "quinoa", "polenta"],
  protein_g: ["pollo petto", "tacchino petto", "merluzzo", "tonno al naturale", "bresaola", "salmone", "vitello",
    "fiocchi di latte", "ricotta di vacca", "albume", "gamberi", "seppia"],
  fat_g: ["olio extravergine di oliva", "mandorle", "noci", "nocciole", "burro di arachidi", "avocado", "semi di chia"],
  fruit: ["mela", "pera", "banana", "arancia", "kiwi", "fragole", "mirtilli", "ananas", "pesca"],
  weight: ["zucchine", "spinaci", "insalata lattuga", "pomodori", "broccoli", "carote", "finocchi", "fagiolini", "peperoni"],
};
const FRUIT = /frutt/i;
export function suggestionQueries(original, category = "") {
  const by = FRUIT.test(category) ? "fruit" : mainMacro(original);
  return SUGGEST[by] || [];
}

// Grammi del nuovo alimento che danno le stesse calorie (per "pareggiare" il pasto).
export function equalKcalGrams(per100, kcal) {
  const per = n(per100?.kcal), target = n(kcal);
  if (per === null || per < 1 || target === null || target <= 0) return null;
  const g = (target * 100) / per;
  return g > 0 && g <= 2000 ? roundGrams(g) : null;
}

// Passo di aggiustamento a mano: 1 g sotto i 20 g, altrimenti 5 g.
export function stepGrams(grams, dir) {
  const g = Number(grams) || 0;
  const step = (dir > 0 ? g : g - 1) < 20 ? 1 : 5;
  return Math.min(2000, Math.max(1, roundGrams(g + dir * step)));
}

// Calorie in più o in meno di una sostituzione rispetto all'alimento del piano.
export const swapKcalDelta = sw => {
  const d = macroDelta(sw?.replaces?.per100, sw?.replaces?.grams, sw?.per100, sw?.grams).kcal;
  return d === null ? null : Math.round(d);
};
