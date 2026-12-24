// Progressione dei carichi e serie target in RM (Nave 10/12, dal suo PDF "Istruzioni allenamento").
//
// Serie target ("3 @ 15 RM", "Target set @ 12RM"): un carico con cui pensi di fare le RM indicate, cedimento già
// nella prima serie anche se ne fai di più o di meno; poi stesso carico e cedimento in ogni serie (le ripetizioni
// scendono, ed è giusto). Si aumenta quando nella PRIMA serie fai RM + 5 ripetizioni, qualunque cosa succeda dopo.
// Quindi con le serie target nessun avviso "sotto il minimo" o "sopra il massimo".
// Carico fisso: si aumenta quando tutte le serie allenanti arrivano al massimo dell'intervallo.
// Back-off carico e add-on carico: si aumenta solo sulla serie che ha toccato il massimo del suo intervallo.
// Back-off intensità: si aumenta solo sulla prima serie.
// Approcci secondari (weight-drop, drop meccanico, superserie, jump set, parziali): conta l'approccio primario.
// La proposta si accetta o si rifiuta: il carico non cambia da solo.
import { practice } from "./practice.js";
import { customMethodIn } from "./trainingMethods.js";
import { parseRepRange, setTarget } from "./trainingRotation.js";

// Approcci senza una regola di aumento: ripetizioni target (si contano le serie), myo-reps, rest-pause, cluster, piramidale.
const NO_PROGRESSION = /myo|rest[- ]?pause|cluster|piramid|ripetizioni target|target rep/i;
const PRIMARY = /carico fisso|back[- ]?off|add[- ]?on|target|\brm\b|\d\s*rm\b/i;
const isDropOnly = text => /drop/i.test(text) && !PRIMARY.test(text);
// Quante ripetizioni oltre le RM servono per salire: 5 nella base, ogni coach può cambiarlo.
export const rmBonus = () => practice().training.rmBonus;

// "Target set @ 12RM", "12 RM", "RM 10", "Target set": metodo RM. Restituisce { rm } (numero o null) oppure null.
export function rmMethod(ex) {
  const text = String(ex?.load || "");
  const m = text.match(/(\d{1,2})\s*RM\b/i) || text.match(/\bRM\s*(\d{1,2})\b/i);
  if (m) return { rm: Number(m[1]) };
  if (/\bRM\b|target set|serie target/i.test(text)) {
    const r = parseRepRange(setTarget(ex, 0).reps);
    return { rm: r ? r.max : null };
  }
  return null;
}

// Ripetizioni fuori dall'intervallo della serie: "low", "high" oppure null. Con le serie target mai:
// si va a cedimento e il numero è quello che viene.
export function repsCheck(ex, index, reps) {
  if (reps === null || reps === undefined || reps === "") return null;
  const n = Number(reps);
  if (!Number.isFinite(n)) return null;
  // Conta l'approccio della riga, se diverso da quello dell'esercizio.
  if (rmMethod({ ...ex, load: setTarget(ex, index).approach })) return null;
  const range = parseRepRange(setTarget(ex, index).reps);
  if (!range) return null;
  return n < range.min ? "low" : n > range.max ? "high" : null;
}

// Testo dell'obiettivo di una serie, per segnaposto ed etichette: con il metodo RM dalla seconda serie "max".
export function repsGoal(ex, index) {
  const rm = rmMethod(ex);
  if (rm && index > 0) return "max";
  if (rm?.rm) return String(rm.rm);
  return setTarget(ex, index).reps || "";
}

// Aumento proposto: nella base +1 kg sotto i 20 kg (manubri, cavi leggeri), +2,5 kg sopra.
export const loadStep = load => {
  const { stepFrom, stepSmall, stepBig } = practice().training;
  return Number(load) < stepFrom ? stepSmall : stepBig;
};

const round = v => Math.round(v * 100) / 100;

// Come si aumenta: "all" (carico fisso, tutte al massimo), "each" (back-off/add-on carico, serie per serie),
// "first" (back-off intensità, solo la prima).
export function progressionRule(ex) {
  const text = String(ex?.load || "");
  const own = customMethodIn(text);
  if (own) return own.rule;
  if (/back[- ]?off\s+intensit/i.test(text)) return "first";
  if (/back[- ]?off|add[- ]?on/i.test(text)) return "each";
  return "all";
}

const kgText = v => String(v).replace(".", ",");

/**
 * Proposta di aumento del carico per un esercizio, dall'ultima seduta in cui compare (prev = previousSets()).
 * Restituisce null oppure { loads: { [indice serie]: nuovo carico }, from, to, step, reason } (solo le serie da aumentare).
 */
export function progressionFor(ex, prev) {
  if (!ex || !prev?.sets?.length || !practice().training.progression) return null;
  const text = String(ex.load || "");
  const own = customMethodIn(text);
  if (own?.rule === "none") return null;
  if (!own && (NO_PROGRESSION.test(text) || isDropOnly(text))) return null;
  const sets = Math.max(1, Number(ex.sets) || 1);
  const work = prev.sets.filter(s => s.kind !== "warmup" && s.set_index < sets);
  const at = i => work.find(s => s.set_index === i);
  const has = s => s && s.load != null && s.load !== "" && Number.isFinite(Number(s.load)) && s.reps != null && s.reps !== "";
  // A corpo libero si propone solo se c'era una zavorra.
  if (ex.bodyweight && !work.some(s => Number(s.load) > 0)) return null;
  const up = from => round(from + loadStep(from));

  const bonus = rmBonus();
  const rm = rmMethod(ex);
  if (rm) {
    const first = at(0);
    if (!has(first) || !rm.rm || Number(first.reps) < rm.rm + bonus) return null;
    const from = Number(first.load);
    const loads = Object.fromEntries(Array.from({ length: sets }, (_, i) => [i, up(from)]));
    return { loads, from, to: up(from), step: loadStep(from),
      reason: `La volta scorsa nella prima serie hai fatto ${first.reps} ripetizioni con ${kgText(from)} kg: ${rm.rm} RM + ${bonus}, è ora di salire.` };
  }

  const rule = progressionRule(ex);
  const atMax = i => { const s = at(i); const r = parseRepRange(setTarget(ex, i).reps); return Boolean(r && has(s) && Number(s.reps) >= r.max); };
  let chosen;
  if (rule === "first") chosen = atMax(0) ? [0] : [];
  else if (rule === "each") chosen = Array.from({ length: sets }, (_, i) => i).filter(atMax);
  else chosen = Array.from({ length: sets }, (_, i) => i).every(atMax) ? Array.from({ length: sets }, (_, i) => i) : [];
  if (!chosen.length) return null;
  const loads = Object.fromEntries(chosen.map(i => [i, up(Number(at(i).load))]));
  const from = Number(at(chosen[0]).load);
  const max = parseRepRange(setTarget(ex, chosen[0]).reps).max;
  const reason = rule === "all"
    ? (sets === 1 ? `La volta scorsa hai chiuso la serie a ${max} ripetizioni, il massimo indicato.`
      : `La volta scorsa hai chiuso tutte le serie al massimo delle ripetizioni (${max}).`)
    : chosen.length === 1
      ? `La volta scorsa la serie ${chosen[0] + 1} è arrivata al massimo (${max} ripetizioni): sali solo su quella.`
      : `La volta scorsa le serie ${chosen.map(i => i + 1).join(" e ")} sono arrivate al massimo: sali solo su quelle.`;
  return { loads, from, to: up(from), step: loadStep(from), reason, partial: chosen.length < sets };
}
