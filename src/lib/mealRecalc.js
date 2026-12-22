// Ricalibrazione dell'intero pasto (Nave 7/12): una sostituzione non si guarda da sola. Se il nuovo alimento
// porta qualche grammo di grassi o di calorie in più, si toglie da un altro ingrediente del pasto che ha
// quel ruolo (es. pane 80 g → fette biscottate 62 g, e la crema di mandorle scende da 20 a 15 g).
// Lo stesso calcolo costruisce un pasto nuovo sul target del piano: alimenti scelti dall'atleta,
// grammature trovate dall'app (es. pinsa, tartare, zucchine e olio per il pranzo).
//
// Regole del metodo, valide per ogni dieta:
// - prima le modifiche semplici: un ingrediente, poi due, mai inseguire il grammo;
// - si toccano gli ingredienti del ruolo giusto (grassi in eccesso → un condimento grasso, non il pane);
// - grammature da cucina, mai assurde; il resto del pasto non si tocca;
// - lo scostamento che resta si dichiara, non si nasconde.

import { tolerance } from "./foodRules.js";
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

// Limiti per ingrediente nella ricalibrazione: gli accessori (condimenti, creme, dolci) possono anche sparire,
// le fonti principali si muovono al massimo del 40%.
const ACCESSORY = new Set(["fat", "sweet"]);
const bounds = (role, grams) => (ACCESSORY.has(role) ? [0, grams * 1.5] : [grams * 0.6, grams * 1.4]);

// Ingrediente adatto a correggere lo scostamento: deve portare il macro che è fuori.
const ROLE_FIXES = { fat_g: ["fat"], carbs_g: ["sweet", "carbs", "fruit"], protein_g: ["protein"], kcal: ["fat", "sweet"] };

/**
 * Proposta di ricalibrazione dopo una o più sostituzioni.
 * delta: quanto la sostituzione ha cambiato il pasto { carbs_g, protein_g, fat_g, kcal }.
 * components: ingredienti del pasto che si possono ritoccare [{ key, name, grams, per100, role }].
 * Torna null se non serve (o non c'è niente di semplice da fare), altrimenti
 * { changes: [{ key, name, from, to }], before: delta, after: scostamento che resta, level }.
 */
export function recalibrate(delta, components) {
  const TOLERANCE = tolerance();
  // Vale la pena solo se qualcosa si sposta di almeno metà tolleranza.
  const worth = KEYS.filter(k => k !== "kcal" && Math.abs(num(delta[k])) >= TOLERANCE[k] / 2);
  if (!worth.length) return null;
  const roles = new Set(worth.flatMap(k => ROLE_FIXES[k]));
  const pool = components.filter(c => c.grams > 0 && c.per100 && roles.has(c.role)).slice(0, 6);
  if (!pool.length) return null;

  const target = zero();
  const startCost = cost(delta);
  let best = null;
  const trySet = set => {
    const items = set.map(c => { const [lo, hi] = bounds(c.role, c.grams); return { per100: c.per100, grams: c.grams, lo, hi }; });
    // base = delta della sostituzione meno i valori attuali degli ingredienti che si muovono.
    const base = set.reduce((s, c) => add(s, amountOf(c.per100, c.grams), -1), { ...delta });
    const raw = solve(items, base, target);
    const grams = raw.map((g, j) => kitchen(g, items[j].lo, items[j].hi));
    const after = set.reduce((s, c, j) => add(s, amountOf(c.per100, grams[j])), base);
    const changes = set.map((c, j) => ({ key: c.key, name: c.name, from: c.grams, to: grams[j] })).filter(ch => ch.to !== ch.from);
    if (!changes.length) return;
    // Ogni ingrediente toccato in più costa: a parità quasi di risultato vince la modifica più semplice.
    const score = cost(after) + 0.6 * (changes.length - 1);
    if (!best || score < best.score) best = { changes, after, score };
  };
  for (const c of pool) trySet([c]);
  if (!best || !withinTolerance(best.after)) for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) trySet([pool[i], pool[j]]);
  // Si propone solo se migliora davvero (almeno a metà strada).
  if (!best || cost(best.after) > startCost * 0.5) return null;
  return { changes: best.changes, before: { ...delta }, after: best.after, level: withinTolerance(best.after) ? "ok" : "warn" };
}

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
