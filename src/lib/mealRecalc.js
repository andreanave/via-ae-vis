// Ricalibrazione dell'intero pasto (Nave 7/12): una sostituzione non si guarda da sola. Se il nuovo alimento
// porta qualche grammo di grassi o di calorie in più, si toglie da un altro ingrediente del pasto che ha
// quel ruolo (es. pane 80 g → fette biscottate 62 g, e la crema di mandorle scende da 20 a 15 g).
// Lo stesso calcolo costruisce un pasto nuovo sul target del piano: alimenti scelti dall'atleta,
// grammature trovate dall'app (es. pinsa, tartare, zucchine e olio per il pranzo).
//
// Regole del metodo, valide per ogni dieta:
// - prima le modifiche semplici: un ingrediente, poi due, mai inseguire il grammo;
// - se manca un macronutriente e il pasto non basta, si aggiunge un alimento che lo porta (olio, frutta secca, fondente, pane);
// - si toccano gli ingredienti del ruolo giusto (grassi in eccesso → un condimento grasso, non il pane);
// - grammature da cucina, mai assurde; il resto del pasto non si tocca;
// - lo scostamento che resta si dichiara, non si nasconde.

import { mealContext, tolerance } from "./foodRules.js";
import { excludedWord } from "./practice.js";
import { foodOf } from "./recipeBook/foods.js";
import { roundGrams } from "./substitution.js";

const KEYS = ["carbs_g", "protein_g", "fat_g", "kcal"];
// Priorità del metodo: carboidrati, proteine, grassi, poi calorie (che seguono dagli altri tre).
const WEIGHT = { carbs_g: 1.2, protein_g: 1.1, fat_g: 1, kcal: 0.5 };
// Peso del "resta vicino al piano": raddoppiare una quantità costa quanto mezzo fuori tolleranza.
const PREFER = 0.25;
const num = v => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? 0 : Number(v));

// Valori di una quantità.
export const amountOf = (per100, grams) => Object.fromEntries(KEYS.map(k => [k, (num(per100?.[k]) * grams) / 100]));
const add = (a, b, s = 1) => Object.fromEntries(KEYS.map(k => [k, num(a?.[k]) + s * num(b?.[k])]));
const zero = () => Object.fromEntries(KEYS.map(k => [k, 0]));

// Costo di uno scostamento: ogni macro misurato in "tolleranze", pesato per priorità.
export function cost(residual) {
  const TOLERANCE = tolerance();
  return KEYS.reduce((s, k) => s + WEIGHT[k] * (num(residual[k]) / TOLERANCE[k]) ** 2, 0);
}
export const withinTolerance = residual => { const tol = tolerance(); return KEYS.every(k => Math.abs(num(residual[k])) <= tol[k]); };

// Arrotondamento da cucina che rispetta i limiti: sotto i 20 g al grammo, sopra a 5 g.
const kitchen = (g, lo, hi) => {
  if (g <= 0.5 && lo <= 0) return 0;
  return Math.min(hi, Math.max(lo, roundGrams(Math.max(g, 1))));
};

/**
 * Minimi quadrati con limiti, per coordinate: pochi ingredienti, converge in poche passate.
 * items: [{ per100, grams (punto di partenza), lo, hi }]; base = valori fissi del resto del pasto; target.
 * Torna i grammi (non arrotondati).
 */
export function solve(items, base, target, passes = 60) {
  const TOLERANCE = tolerance();
  const g = items.map(i => i.grams);
  const tot = () => items.reduce((s, it, j) => add(s, amountOf(it.per100, g[j])), base);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < items.length; j++) {
      const per = items[j].per100;
      const others = add(tot(), amountOf(per, g[j]), -1);
      // Minimo di Σ w (others + x·per/100 − target)² / tol² in x, più (se c'è) un piccolo costo per allontanarsi
      // dalla quantità del piano: fra tante soluzioni vince quella che cambia meno le cose (modifiche semplici).
      let num0 = 0, den = 0;
      for (const k of KEYS) {
        const a = num(per[k]) / 100, r = num(others[k]) - num(target[k]);
        const w = WEIGHT[k] / TOLERANCE[k] ** 2;
        num0 += w * a * r; den += w * a * a;
      }
      const pref = items[j].prefer;
      if (pref > 0) { const mu = PREFER / Math.max(pref, 10) ** 2; num0 -= mu * pref; den += mu; }
      if (den > 0) g[j] = Math.min(items[j].hi, Math.max(items[j].lo, -num0 / den));
    }
  }
  return g;
}

// Senza esagerazioni (Nave 25/12): quanto si può aggiungere in tutto per compensare, in grammi di macronutriente
// (10 g di grassi = due cucchiaini d'olio, 30 g di carboidrati = 40 g di pasta).
const MAX_ADD = { carbs_g: 30, protein_g: 15, fat_g: 10 };
const MACRO = { fat: "fat_g", sweet: "carbs_g", carbs: "carbs_g", fruit: "carbs_g", protein: "protein_g" };
// Limiti per ingrediente nella ricalibrazione: gli accessori (condimenti, creme, dolci) possono anche sparire,
// le fonti principali si muovono al massimo del 40%. Un condimento piccolo può crescere di un cucchiaino (5 g di grassi).
const ACCESSORY = new Set(["fat", "sweet"]);
function bounds(role, grams, per100) {
  const per = num(per100?.[MACRO[role]]) / 100;
  const more = g => (per > 0 ? g / per : 0);
  const lo = ACCESSORY.has(role) ? 0 : grams * 0.6;
  let hi = grams * (ACCESSORY.has(role) ? 1.5 : 1.4);
  if (role === "fat") hi = Math.max(hi, grams + more(5));
  if (per > 0) hi = Math.min(hi, grams + more(MAX_ADD[MACRO[role]]));
  return [lo, hi];
}

// Ingrediente adatto a correggere lo scostamento: deve portare il macro che è fuori.
const ROLE_FIXES = { fat_g: ["fat"], carbs_g: ["sweet", "carbs", "fruit"], protein_g: ["protein"], kcal: ["fat", "sweet"] };

// Quello che un pasto può ricevere in più quando mancano grassi o carboidrati e gli ingredienti del piano non bastano
// (Nave 25/12: «posso sempre compensare con olio, cioccolato fondente, frutta secca»). Una proposta sola per tipo (kind).
// at: dove si mangia; min, max, step: porzioni da cucina; has: se il pasto ce l'ha già si ritocca quello.
const MAIN = "principale", BREAKFAST = "colazione", SNACK = "spuntino";
const EXTRAS = [
  { id: "olio", kind: "olio", food: "olio extravergine d'oliva", name: "Olio extravergine d'oliva", macro: "fat_g", at: [MAIN], min: 3, max: 10, step: 1, has: /\bolio\b/i },
  { id: "mandorle", kind: "secca", food: "mandorle", name: "Mandorle", macro: "fat_g", at: [MAIN, BREAKFAST, SNACK], min: 5, max: 20, step: 5, has: /mandorl/i },
  { id: "noci", kind: "secca", food: "noci", name: "Noci", macro: "fat_g", at: [MAIN, BREAKFAST, SNACK], min: 5, max: 15, step: 5, has: /\bnoc[ei]\b/i },
  { id: "fondente", kind: "cioccolato", food: "cioccolato fondente 85%", name: "Cioccolato fondente 85%", macro: "fat_g", at: [MAIN, BREAKFAST, SNACK], min: 5, max: 20, step: 5, has: /cioccolat/i },
  { id: "avocado", kind: "avocado", food: "avocado", name: "Avocado", macro: "fat_g", at: [MAIN], min: 20, max: 40, step: 10, has: /avocado/i },
  { id: "pane", kind: "pane", food: "pane integrale", name: "Pane integrale", macro: "carbs_g", at: [MAIN], min: 20, max: 60, step: 10, has: /\bpane\b/i },
  { id: "avena", kind: "cereali", food: "fiocchi d'avena", name: "Fiocchi d'avena", macro: "carbs_g", at: [BREAKFAST], min: 10, max: 40, step: 5, has: /avena/i },
  { id: "gallette", kind: "gallette", food: "gallette di riso", name: "Gallette di riso", macro: "carbs_g", at: [MAIN, BREAKFAST, SNACK], min: 8, max: 32, step: 8, has: /gallett/i },
  { id: "miele", kind: "miele", food: "miele", name: "Miele", macro: "carbs_g", at: [BREAKFAST, SNACK], min: 5, max: 20, step: 5, has: /miele/i },
];
// names: tutti gli alimenti del pasto; avoid: esclusioni dell'atleta (allergie, intolleranze), null se non ne ha.
export const extrasFor = ({ mealName = "", names = [], avoid = null } = {}) => EXTRAS
  .filter(e => e.at.includes(mealContext(mealName)) && !names.some(n => e.has.test(n)) && !avoid?.(e.name) && !excludedWord(e.name))
  .map(e => ({ ...e, per100: foodOf(e.food).per100 }));

const stepped = (g, e) => { const v = Math.round(g / e.step) * e.step; return v < e.min ? 0 : Math.min(e.max, v); };

/**
 * Modi per riportare in pari il pasto dopo una o più sostituzioni, al massimo tre: prima quelli dentro la tolleranza.
 * delta: quanto la sostituzione ha cambiato il pasto { carbs_g, protein_g, fat_g, kcal }.
 * components: ingredienti del pasto che si possono ritoccare [{ key, name, grams, per100, role }].
 * extras: alimenti che si possono aggiungere (extrasFor), usati solo se manca il loro macronutriente.
 * Ogni proposta: { changes: [{ key, name, from, to, extra? }], before: delta, after: scostamento che resta, level }.
 * Lista vuota se non serve o se non c'è niente di semplice da fare.
 */
export function compensate(delta, components, extras = []) {
  const TOLERANCE = tolerance();
  // Vale la pena solo se qualcosa si sposta di almeno metà tolleranza.
  const worth = KEYS.filter(k => k !== "kcal" && Math.abs(num(delta[k])) >= TOLERANCE[k] / 2);
  if (!worth.length) return [];
  const roles = new Set(worth.flatMap(k => ROLE_FIXES[k]));
  const pool = components.filter(c => c.grams > 0 && c.per100 && roles.has(c.role)).slice(0, 6);
  // Un alimento nuovo solo se manca più della tolleranza: per meno non vale la pena.
  const adds = extras.filter(e => num(delta[e.macro]) <= -TOLERANCE[e.macro]);

  const target = zero();
  const startCost = cost(delta);
  const attempt = (set, extra = null) => {
    const items = set.map(c => { const [lo, hi] = bounds(c.role, c.grams, c.per100); return { per100: c.per100, grams: c.grams, lo, hi }; });
    if (extra) items.push({ per100: extra.per100, grams: extra.min, lo: 0, hi: extra.max });
    // base = delta della sostituzione meno i valori attuali degli ingredienti che si muovono.
    const base = set.reduce((s, c) => add(s, amountOf(c.per100, c.grams), -1), { ...delta });
    const raw = solve(items, base, target);
    const grams = raw.map((g, j) => (extra && j === set.length ? stepped(g, extra) : kitchen(g, items[j].lo, items[j].hi)));
    if (extra && !grams[set.length]) return null;
    const after = items.reduce((s, it, j) => add(s, amountOf(it.per100, grams[j])), base);
    const changes = set.map((c, j) => ({ key: c.key, name: c.name, from: c.grams, to: grams[j] })).filter(ch => ch.to !== ch.from);
    if (extra) changes.push({ key: `+${extra.id}`, name: extra.name, from: 0, to: grams[set.length], extra: { per100: extra.per100, kind: extra.kind } });
    if (!changes.length) return null;
    const more = items.reduce((s, it, j) => add(s, amountOf(it.per100, Math.max(0, grams[j] - (set[j]?.grams || 0)))), zero());
    if (Object.keys(MAX_ADD).some(k => more[k] > MAX_ADD[k] * 1.1)) return null;
    // Ogni ingrediente toccato in più costa: a parità quasi di risultato vince la modifica più semplice.
    return { changes, after, extra, score: cost(after) + 0.6 * (changes.length - 1) + (extra ? 0.3 : 0) };
  };
  const better = (a, b) => (!a ? b : !b || a.score <= b.score ? a : b);
  // Si propone solo se migliora davvero (almeno a metà strada).
  const good = p => p && cost(p.after) <= startCost * 0.5;

  // Con gli ingredienti del piano: uno, poi due.
  let own = pool.reduce((best, c) => better(best, attempt([c])), null);
  if (!own || !withinTolerance(own.after)) for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) own = better(own, attempt([pool[i], pool[j]]));
  // Con un alimento in più, da solo o insieme al ritocco di un ingrediente: uno per tipo.
  const byKind = new Map();
  for (const e of adds) {
    let best = attempt([], e);
    if (!best || !withinTolerance(best.after)) for (const c of pool) best = better(best, attempt([c], e));
    if (good(best)) byKind.set(e.kind, better(byKind.get(e.kind), best));
  }
  return [...(good(own) ? [own] : []), ...byKind.values()]
    .map(p => ({ ...p, level: withinTolerance(p.after) ? "ok" : "warn" }))
    // Prima quello che c'è già nel pasto, poi le aggiunte nell'ordine di EXTRAS (l'olio prima dell'avocado).
    .sort((a, b) => (a.level === b.level ? EXTRAS.findIndex(e => e.id === a.extra?.id) - EXTRAS.findIndex(e => e.id === b.extra?.id) : a.level === "ok" ? -1 : 1))
    .slice(0, 3)
    .map(({ changes, after, level }) => ({ changes, before: { ...delta }, after, level }));
}

// La proposta migliore con i soli ingredienti del pasto, o null.
export const recalibrate = (delta, components) => compensate(delta, components)[0] || null;

/**
 * Pasto costruito sul target: l'atleta sceglie gli alimenti, l'app trova le grammature.
 * items: [{ name, per100, role, grams? }]; target: { carbs_g, protein_g, fat_g, kcal } del pasto nel piano.
 * Limiti per ruolo pensati per un piatto vero (niente 60 g di olio per arrivare ai grassi).
 * Torna { rows: [{ name, grams, ...valori }], total, target, diff, level }.
 */
const COMPOSE_BOUNDS = { carbs: [30, 400], protein: [30, 350], fat: [0, 25], veg: [80, 400], fruit: [80, 300], sweet: [0, 40] };
const COMPOSE_START = { carbs: 100, protein: 120, fat: 10, veg: 200, fruit: 150, sweet: 15 };

export function composeMeal(items, target) {
  const list = items.map(i => {
    // Alimento preso dal piano (prefer = grammi del piano): si muove attorno a quella quantità.
    const around = i.prefer > 0 ? (ACCESSORY.has(i.role) ? [0, i.prefer * 2] : [i.prefer * 0.25, i.prefer * 2]) : null;
    const [lo, hi] = i.fixed ? [i.grams, i.grams] : i.bounds || around || COMPOSE_BOUNDS[i.role] || [0, 300];
    return { ...i, lo, hi, grams: i.grams ?? i.prefer ?? COMPOSE_START[i.role] ?? 100 };
  });
  // La verdura non si usa per inseguire i carboidrati: resta alla sua porzione.
  const solveFor = list.filter(i => i.role !== "veg" && !i.fixed);
  const fixed = list.filter(i => i.role === "veg" || i.fixed);
  const base = fixed.reduce((s, i) => add(s, amountOf(i.per100, i.grams)), zero());
  const raw = solve(solveFor, base, target, 120);
  const grams = new Map(solveFor.map((i, j) => [i, kitchen(raw[j], i.lo, i.hi)]));
  const rows = list.map(i => {
    const g = grams.has(i) ? grams.get(i) : i.grams;
    return { name: i.name, role: i.role, grams: g, source: i.source, ...amountOf(i.per100, g) };
  });
  const total = rows.reduce((s, r) => add(s, r), zero());
  const diff = add(total, target, -1);
  return { rows, total, target, diff, level: withinTolerance(diff) ? "ok" : "warn" };
}
