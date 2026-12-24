// Regole di lavoro di uno studio o di un coach (Nave 21/12): la base qui sotto è l'app com'è per tutti, ogni studio e
// ogni coach ne cambia solo dei pezzi (tabella practice_settings, funzione practice_for). Chi non cambia niente usa la base.
// Le funzioni di calcolo (progressione, riscaldamento, sostituzioni, ricette) leggono le regole correnti con practice();
// i componenti usano usePractice(), così si ridisegnano quando arrivano.
import { useSyncExternalStore } from "react";

export const PRACTICE_BASE = {
  training: {
    hiddenMethods: [], // approcci dell'app che il coach non usa (nomi di APPROACHES)
    customMethods: [], // metodiche del coach: { id, name, text, rule }
    methodTexts: {}, // spiegazioni riscritte dal coach: { idMetodica: testo }
    repMode: "range", // ripetizioni di un esercizio nuovo: range | fixed | rm
    newSets: 3, // serie di un esercizio nuovo
    newRest: 90, // recupero di un esercizio nuovo (secondi)
    restPresets: [45, 60, 90, 120, 150, 180, 240],
    progression: true, // proposta di aumento del carico all'atleta
    rmBonus: 5, // serie target: si sale a RM + tante ripetizioni
    stepSmall: 1, // aumento sotto la soglia (kg)
    stepBig: 2.5, // aumento dalla soglia in su (kg)
    stepFrom: 20, // soglia (kg)
    warmup: {}, // scale di riscaldamento cambiate: { "2": [[60, 8], [80, 4]] } (percentuale, ripetizioni)
  },
  nutrition: {
    // Tolleranze di sostituzioni e ricette; 0 = quel valore non si controlla.
    tolCarbs: 5, tolProtein: 3, tolFat: 3, tolKcal: 40,
    mealRule: true, // niente cibi salati a colazione o da colazione a cena
    swaps: "free", // free = l'atleta cerca nel catalogo; agreed = solo le alternative messe dal coach
    excluded: [], // parole: alimenti che l'app non propone (sostituzioni e ricettario di base)
    baseRecipes: true, // ricettario di base dell'app
    hiddenRecipes: [], // ricette di base tolte (key)
    recipesFitOnly: false, // solo ricette di base dentro la tolleranza del pasto
    recipeMaxKcal: null, recipeMaxCarbs: null, recipeMaxFat: null, recipeMinProtein: null, // limiti per porzione
    athleteRecipes: true, // l'atleta può aggiungere ricette sue
    offListFruit: "estimate", // frutto fuori dalla tabella del piano: estimate = l'app stima i grammi e avvisa; list = solo quelli dell'elenco
    extraFruits: [], // frutti aggiunti dal coach alla tabella del piano: { name, grams }
  },
};

export const PROGRESSION_RULES = {
  all: "Quando tutte le serie arrivano al massimo",
  each: "Serie per serie",
  first: "Solo sulla prima serie",
  none: "Nessuna proposta",
};

const isObj = v => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const number = (v, lo, hi, fallback) => {
  if (v === null || v === undefined || v === "" || !Number.isFinite(Number(v))) return fallback;
  return Math.min(hi, Math.max(lo, Number(v)));
};
const strings = (v, max, len = 60) => [...new Set((Array.isArray(v) ? v : []).filter(x => typeof x === "string")
  .map(x => x.trim().slice(0, len)).filter(Boolean))].slice(0, max);

const cleanMethod = m => (isObj(m) && typeof m.name === "string" && m.name.trim() && typeof m.id === "string" && m.id.startsWith("x-")
  ? { id: m.id, name: m.name.trim().slice(0, 40), text: String(m.text || "").slice(0, 2000), rule: PROGRESSION_RULES[m.rule] ? m.rule : "all" } : null);
const cleanFruits = v => {
  const seen = new Set();
  return (Array.isArray(v) ? v : []).filter(x => isObj(x) && typeof x.name === "string" && x.name.trim().length >= 2 && Number(x.grams) >= 1)
    .map(x => ({ name: x.name.trim().slice(0, 60), grams: Math.round(Math.min(1500, Number(x.grams))) }))
    .filter(x => !seen.has(x.name.toLowerCase()) && seen.add(x.name.toLowerCase())).slice(0, 60);
};
const cleanWarmup = v => Object.fromEntries(Object.entries(isObj(v) ? v : {})
  .filter(([n, rows]) => /^[1-5]$/.test(n) && Array.isArray(rows) && rows.length === Number(n) && rows.every(Array.isArray))
  .map(([n, rows]) => [n, rows.map(([pct, reps]) => [number(pct, 5, 100, 50), Math.round(number(reps, 1, 30, 5))])]));

// Come si legge ogni voce: chi arriva dal database non è mai creduto sulla parola.
const READ = {
  training: {
    hiddenMethods: v => strings(v, 40),
    customMethods: v => (Array.isArray(v) ? v : []).map(cleanMethod).filter(Boolean).slice(0, 30),
    methodTexts: v => Object.fromEntries(Object.entries(isObj(v) ? v : {}).filter(([, t]) => typeof t === "string" && t.trim()).map(([k, t]) => [k, t.slice(0, 2000)])),
    repMode: (v, d) => (["range", "fixed", "rm"].includes(v) ? v : d),
    newSets: (v, d) => Math.round(number(v, 1, 10, d)),
    newRest: (v, d) => Math.round(number(v, 0, 600, d)),
    restPresets: (v, d) => {
      const list = [...new Set((Array.isArray(v) ? v : []).map(Number).filter(n => Number.isFinite(n) && n >= 5 && n <= 600))].sort((a, b) => a - b).slice(0, 7);
      return list.length ? list : d;
    },
    progression: (v, d) => (typeof v === "boolean" ? v : d),
    rmBonus: (v, d) => Math.round(number(v, 1, 15, d)),
    stepSmall: (v, d) => number(v, 0.25, 10, d),
    stepBig: (v, d) => number(v, 0.25, 20, d),
    stepFrom: (v, d) => number(v, 0, 200, d),
    warmup: v => cleanWarmup(v),
  },
  nutrition: {
    tolCarbs: (v, d) => number(v, 0, 60, d), tolProtein: (v, d) => number(v, 0, 60, d),
    tolFat: (v, d) => number(v, 0, 60, d), tolKcal: (v, d) => number(v, 0, 400, d),
    mealRule: (v, d) => (typeof v === "boolean" ? v : d),
    swaps: (v, d) => (["free", "agreed"].includes(v) ? v : d),
    excluded: v => strings(v, 60, 40).filter(x => x.length >= 3),
    baseRecipes: (v, d) => (typeof v === "boolean" ? v : d),
    hiddenRecipes: v => strings(v, 200, 80),
    recipesFitOnly: (v, d) => (typeof v === "boolean" ? v : d),
    recipeMaxKcal: v => number(v, 50, 3000, null), recipeMaxCarbs: v => number(v, 1, 400, null),
    recipeMaxFat: v => number(v, 1, 200, null), recipeMinProtein: v => number(v, 1, 200, null),
    athleteRecipes: (v, d) => (typeof v === "boolean" ? v : d),
    offListFruit: (v, d) => (["estimate", "list"].includes(v) ? v : d),
    extraFruits: v => cleanFruits(v),
  },
};

// Regole complete da una o più righe sovrapposte (studio, poi coach), sopra la base.
export function resolvePractice(...layers) {
  const out = {};
  for (const area of Object.keys(PRACTICE_BASE)) {
    out[area] = { ...PRACTICE_BASE[area] };
    for (const layer of layers) {
      const own = isObj(layer?.[area]) ? layer[area] : {};
      for (const key of Object.keys(PRACTICE_BASE[area])) if (key in own) out[area][key] = READ[area][key](own[key], out[area][key]);
    }
  }
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const isChanged = (rules, parent, area, keys) => keys.some(k => !same(rules[area][k], parent[area][k]));

// Quello che si salva: solo le voci diverse da ciò che si eredita.
export function practiceDiff(rules, parent = PRACTICE_BASE) {
  const out = {};
  for (const area of Object.keys(PRACTICE_BASE)) {
    const own = Object.fromEntries(Object.keys(PRACTICE_BASE[area]).filter(k => !same(rules[area][k], parent[area][k])).map(k => [k, rules[area][k]]));
    if (Object.keys(own).length) out[area] = own;
  }
  return out;
}

// ── Regole correnti ─────────────────────────────────────────────────────────
let current = resolvePractice();
const listeners = new Set();
export const practice = () => current;
export function setPractice(raw) {
  const next = resolvePractice(raw);
  if (same(next, current)) return;
  current = next;
  listeners.forEach(fn => fn());
}
const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const usePractice = () => useSyncExternalStore(subscribe, practice, practice);

// ── Alimenti esclusi ────────────────────────────────────────────────────────
const plain = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
// «tonno» trova «Tonno al naturale» ma non «cotonno»: la parola esclusa deve iniziare una parola del nome.
export const excludedWord = (name, words = current.nutrition.excluded) => {
  const hay = ` ${plain(name)}`;
  return words.find(w => plain(w) && hay.includes(` ${plain(w)}`)) || null;
};
