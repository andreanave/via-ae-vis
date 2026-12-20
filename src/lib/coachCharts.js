// Grafici del Report del coach (6/12): ogni grafico ha due assi verticali (sinistra e destra), una linea
// per ogni variabile e sempre lo stesso colore per la stessa variabile, in tutti i grafici.
// Minimo e massimo di ogni scala li può fissare il coach per quell'atleta; vuoti = automatici.

export const SCALES = {
  kcal: { label: "Kcal", unit: "kcal" },
  macro: { label: "Macronutrienti", unit: "g" },
  weight: { label: "Peso corporeo", unit: "kg" },
  steps: { label: "Passi", unit: "passi" },
  sets: { label: "Serie allenanti", unit: "serie" },
  scores: { label: "Allenamenti, stress, stanchezza e sonno", unit: "", floor: [0, 10] },
};

// Colori fissi, leggibili su fondo chiaro e scuro. Peso sempre blu (richiesta di Nave).
export const VARIABLES = {
  kcal: { label: "Kcal del piano", scale: "kcal", color: "#E07A1F", decimals: 0, pick: r => r.plan?.kcal },
  carbs: { label: "Carboidrati", scale: "macro", color: "#C9A227", decimals: 0, unit: "g", pick: r => r.plan?.carbs },
  protein: { label: "Proteine", scale: "macro", color: "#C2417A", decimals: 0, unit: "g", pick: r => r.plan?.protein },
  fat: { label: "Grassi", scale: "macro", color: "#8E5AC8", decimals: 0, unit: "g", pick: r => r.plan?.fat },
  weight: { label: "Peso corporeo", scale: "weight", color: "#2F6FD6", decimals: 1, unit: "kg", pick: r => r.weight },
  steps: { label: "Passi", scale: "steps", color: "#2E9E6A", decimals: 0, pick: r => r.steps },
  workouts: { label: "Allenamenti", scale: "scores", color: "#0E9AA7", decimals: 0, unit: "sedute", pick: r => r.workouts },
  stress: { label: "Stress", scale: "scores", color: "#D64545", decimals: 1, pick: r => r.stress },
  fatigue: { label: "Stanchezza", scale: "scores", color: "#9C6B4E", decimals: 1, pick: r => r.fatigue },
  sets: { label: "Serie allenanti", scale: "sets", color: "#3D5A80", decimals: 0, unit: "serie", pick: r => r.sets },
  sleep: { label: "Ore di sonno", scale: "scores", color: "#5BA8E0", decimals: 1, unit: "h", pick: r => r.sleep },
};

// [sinistra] × [destra], come nella lista di Nave.
export const CHARTS = [
  { id: "kcal-macro", title: "Kcal e macronutrienti", left: ["kcal"], right: ["carbs", "protein", "fat"] },
  { id: "kcal-weight", title: "Kcal e peso corporeo", left: ["kcal"], right: ["weight"] },
  { id: "weight-steps", title: "Peso corporeo e passi", left: ["weight"], right: ["steps"] },
  // Nave 20/12: solo il numero totale di serie allenanti (non più kg × rip.); l'id resta per le scelte già salvate.
  { id: "volume-kcal", title: "Serie allenanti e kcal", left: ["sets"], right: ["kcal"] },
  { id: "kcal-load", title: "Kcal, allenamenti, stress, stanchezza e sonno", left: ["kcal"], right: ["workouts", "stress", "fatigue", "sleep"] },
];

const num = v => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** Serie di una variabile sulle settimane: [{ x: weekEnd, value }]. */
export const seriesOf = (rows, key) => rows.map(r => ({ x: r.weekEnd, value: num(VARIABLES[key].pick(r)) }));

/** Limiti di un asse: quelli del coach se validi, altrimenti dai dati con un po' di margine. */
export function axisDomain(scaleKey, values, ranges = {}) {
  const set = ranges?.[scaleKey] || {};
  const vals = values.filter(v => v !== null);
  const floor = SCALES[scaleKey]?.floor;
  let lo, hi;
  if (vals.length) {
    lo = Math.min(...vals); hi = Math.max(...vals);
    const span = hi - lo || Math.abs(hi) * 0.05 || 1;
    lo -= span * 0.12; hi += span * 0.12;
    if (lo < 0 && Math.min(...vals) >= 0) lo = 0;
  } else { lo = 0; hi = 1; }
  if (floor) { lo = Math.min(lo, floor[0]); hi = Math.max(hi, floor[1]); }
  const min = num(set.min), max = num(set.max);
  if (min !== null) lo = min;
  if (max !== null) hi = max;
  if (!(hi > lo)) return { min: lo, max: lo + 1, custom: min !== null || max !== null };
  return { min: lo, max: hi, custom: min !== null || max !== null };
}

/** Pulisce i limiti scritti dal coach: solo numeri, minimo sotto il massimo; il resto torna automatico. */
export function cleanRanges(input) {
  const out = {};
  for (const key of Object.keys(SCALES)) {
    const min = num(String(input?.[key]?.min ?? "").replace(",", "."));
    const max = num(String(input?.[key]?.max ?? "").replace(",", "."));
    if (min !== null && max !== null && min >= max) continue;
    const r = {};
    if (min !== null) r.min = min;
    if (max !== null) r.max = max;
    if (Object.keys(r).length) out[key] = r;
  }
  return out;
}

/** Tacche "tonde" tra min e max (4-6 valori). */
export function niceTicks(min, max, count = 5) {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / (count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw;
  const out = [];
  for (let t = Math.ceil(min / step - 1e-9) * step; t <= max + 1e-9; t += step) out.push(Number(t.toFixed(6)));
  return out;
}
