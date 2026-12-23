// Riscaldamento calcolato dal carico allenante. Regole di Nave:
// - una serie: 70% × 8 (21/12)
// - due serie: 60% × 8, 80% × 4 (Nave 23/12: la prima al 60%, non al 62,5% ricavato dal vocale del 30/11 "80 kg → 50×8 e 65×4")
// - tre serie: 50% × 8, 70% × 4, 90% × 2 (21/12)
// Quattro e cinque serie restano una scala crescente. Carichi arrotondati a 2,5 kg e mai sotto il bilanciere
// vuoto (20 kg) quando il carico allenante lo permette.
import { practice } from "./practice.js";

export const LADDERS = {
  1: [[0.7, 8]],
  2: [[0.6, 8], [0.8, 4]],
  3: [[0.5, 8], [0.7, 4], [0.9, 2]],
  4: [[0.4, 10], [0.55, 6], [0.7, 4], [0.85, 2]],
  5: [[0.4, 10], [0.5, 8], [0.6, 5], [0.75, 3], [0.88, 1]],
};
// Scala da usare: quella del coach se l'ha cambiata, altrimenti la base.
export const ladderOf = n => practice().training.warmup[n]?.map(([pct, reps]) => [pct / 100, reps]) || LADDERS[n];
export const MAX_WARMUP = 5;
const round = (kg, step) => Math.round(kg / step) * step;
const clampCount = count => Math.min(MAX_WARMUP, Math.max(0, Math.round(Number(count) || 0)));

// Serie di riscaldamento con carico (null se il carico allenante non si conosce o è a corpo libero),
// ripetizioni e percentuale: tante quante richieste, sempre nell'ordine della scala.
export function warmupLadder(workLoad, count, { step = 2.5, minLoad = 20 } = {}) {
  const n = clampCount(count);
  if (!n) return [];
  const work = Number(workLoad);
  const known = workLoad !== null && workLoad !== undefined && workLoad !== "" && Number.isFinite(work) && work > 0;
  return ladderOf(n).map(([pct, reps]) => {
    if (!known) return { load: null, reps, pct };
    let load = round(work * pct, step);
    if (work > minLoad) load = Math.max(minLoad, load);
    if (load >= work) load = Math.max(0, round(work - step, step)) || null;
    return { load, reps, pct };
  });
}

// Come warmupLadder, senza le righe che non hanno senso (carico sconosciuto o uguale alla serie prima).
export function warmupSets(workLoad, count, opts) {
  const out = [];
  for (const s of warmupLadder(workLoad, count, opts)) {
    if (s.load == null) continue;
    if (out.length && s.load <= out.at(-1).load) continue;
    out.push(s);
  }
  return out;
}

// Quante serie di riscaldamento ha fatto l'ultima volta (righe in workout_logs.warmups, cercate per id
// dell'esercizio o per nome, così si ritrovano anche se la scheda cambia o in un allenamento bonus).
const nameKey = s => String(s || "").trim().toLowerCase();
export function lastWarmupCount({ exercise, workouts = [], excludeWorkoutId = null }) {
  const sorted = workouts.filter(w => w && w.id !== excludeWorkoutId && w.warmups && typeof w.warmups === "object")
    .sort((a, b) => (b.performed_on || "").localeCompare(a.performed_on || "") || (b.started_at || "").localeCompare(a.started_at || ""));
  for (const w of sorted) {
    const own = w.warmups[exercise.id];
    const rows = Array.isArray(own) && own.length ? own
      : Object.values(w.warmups).find(r => Array.isArray(r) && r.length && r.some(x => nameKey(x?.name) === nameKey(exercise.name)));
    if (rows?.length) return rows.length;
  }
  return 0;
}

// Righe del riscaldamento (Nave 21/12): come le serie normali ma senza niente da scrivere, i carichi si calcolano
// da soli dalla prima serie allenante. Quante: almeno quelle chieste dal coach; se l'atleta oggi ne ha aggiunte o
// tolte decidono quelle di oggi (saved = righe salvate oggi), altrimenti quante ne aveva fatte l'ultima volta.
export function warmupPlan({ count = 0, workLoad = null, saved, last = 0 }) {
  const min = clampCount(count);
  const n = Array.isArray(saved) ? clampCount(Math.max(min, saved.length)) : clampCount(Math.max(min, last));
  return warmupLadder(workLoad, n).map((s, k) => ({ k, ...s }));
}
