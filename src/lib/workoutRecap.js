// Riepilogo di fine seduta (Nave 10/12, spunto dalla sua app di allenamento): quante sedute in tutto e in
// settimana, peso sollevato, serie, ripetizioni e la miglior serie di ogni esercizio, con i record.
import { addDays } from "./checkinMath.js";
import { repsCount, repsUnit, setVolume } from "./timedSets.js";

const kgText = n => `${String(Math.round(Number(n) * 100) / 100).replace(".", ",")} kg`;

// Testo del carico di una serie: resistenza scritta (elastico), zavorra con il "+", chili, oppure corpo libero.
export const setLoadText = (s, { bodyweight = false } = {}) => {
  const r = (s?.resistance || "").trim();
  if (r) return r;
  if (s?.load === null || s?.load === undefined || s?.load === "") return "—";
  const n = Number(s.load);
  if (bodyweight && n === 0) return "corpo libero";
  return `${bodyweight ? "+" : ""}${kgText(n)}`;
};

// Lunedì della settimana di un giorno "aaaa-mm-gg".
export const mondayOf = iso => {
  const wd = new Date(`${iso}T12:00:00`).getDay();
  return addDays(iso, -((wd + 6) % 7));
};

const nameKey = s => (s?.exercise_name || s?.name || "").trim().toLowerCase();

// Miglior serie: la più pesante (a parità, più ripetizioni). Senza carico (corpo libero, elastico): più ripetizioni.
export const bestSet = sets => {
  const list = sets.filter(s => s.reps != null || Number(s.load) > 0);
  if (!list.length) return null;
  const heavy = list.some(s => Number(s.load) > 0);
  return [...list].sort((a, b) => heavy
    ? (Number(b.load) || 0) - (Number(a.load) || 0) || (Number(b.reps) || 0) - (Number(a.reps) || 0)
    : (Number(b.reps) || 0) - (Number(a.reps) || 0))[0];
};

export const bestSetText = (s, { bodyweight = false } = {}) => {
  if (!s) return "—";
  const reps = repsUnit(s);
  if ((s.resistance || "").trim()) return `${s.resistance.trim()} × ${reps}`;
  if (Number(s.load) > 0) return `${bodyweight ? "+" : ""}${kgText(s.load)} × ${reps}`;
  if (s.timed && s.reps != null) return `${s.reps} ${Number(s.reps) === 1 ? "secondo" : "secondi"}`;
  return s.reps != null ? `${s.reps} ${s.reps === 1 ? "ripetizione" : "ripetizioni"}` : "—";
};

// Riepilogo di una seduta. workouts e sets: tutto lo storico noto (per i numeri progressivi e i record).
export function workoutRecap({ workout, workouts = [], sets = [], exercises = [] }) {
  const mine = sets.filter(s => s.workout_id === workout.id && !s.deleted);
  const work = mine.filter(s => s.done_at && s.kind !== "warmup");
  const byEx = new Map();
  for (const s of work) {
    const key = s.session_exercise_id || nameKey(s);
    if (!byEx.has(key)) byEx.set(key, []);
    byEx.get(key).push(s);
  }
  const exById = Object.fromEntries(exercises.map(e => [e.id, e]));
  // Ordine della scheda, poi gli esercizi fuori scheda nell'ordine in cui sono stati fatti.
  const order = exercises.map(e => e.id);
  const keys = [...byEx.keys()].sort((a, b) => {
    const ia = order.indexOf(a), ib = order.indexOf(b);
    return (ia === -1 ? 1e6 : ia) - (ib === -1 ? 1e6 : ib);
  });
  // Seduta precedenti completate (per i record): stesso esercizio della scheda o stesso nome.
  const before = new Set(workouts.filter(w => w.id !== workout.id && w.status === "done"
    && (w.performed_on < workout.performed_on || (w.performed_on === workout.performed_on && (w.finished_at || "") < (workout.finished_at || ""))))
    .map(w => w.id));
  const pastSets = sets.filter(s => before.has(s.workout_id) && s.done_at && s.kind !== "warmup");

  const rows = keys.map(key => {
    const list = byEx.get(key);
    const ex = exById[key] || null;
    const name = ex?.name || list[0].exercise_name || "Esercizio";
    const bodyweight = Boolean(ex?.bodyweight);
    const best = bestSet(list);
    const past = pastSets.filter(s => s.session_exercise_id === key || nameKey(s) === name.trim().toLowerCase());
    const pastMax = Math.max(0, ...past.map(s => Number(s.load) || 0));
    // Record solo se c'è uno storico con cui confrontarsi e il carico è salito davvero.
    const record = Boolean(best && past.length && Number(best.load) > 0 && Number(best.load) > pastMax);
    return { key, name, count: list.length, best, bestText: bestSetText(best, { bodyweight }), record,
      // Le serie in ordine, per la corona dell'immagine da condividere (src/lib/storyCard.js).
      sets: [...list].sort((a, b) => (a.set_index ?? 0) - (b.set_index ?? 0)).map(s => ({ load: Number(s.load) || 0, reps: Number(s.reps) || 0 })) };
  });

  const volume = work.reduce((n, s) => n + setVolume(s), 0);
  const reps = work.reduce((n, s) => n + repsCount(s), 0);
  const done = workouts.filter(w => w.status === "done" || w.id === workout.id);
  const monday = mondayOf(workout.performed_on);
  const sunday = addDays(monday, 6);
  const inWeek = done.filter(w => w.performed_on >= monday && w.performed_on <= sunday).length;
  const upTo = done.filter(w => w.performed_on <= workout.performed_on).length;
  return { volume: Math.round(volume), sets: work.length, reps, exercises: rows, weekCount: inWeek, localCount: upTo, records: rows.filter(r => r.record).length };
}

// Testo da condividere (messaggi, WhatsApp, social).
export const recapShareText = ({ workout, recap, total, durationText }) => [
  `${workout.session_name || "Allenamento"}${total ? ` · il mio ${total}° allenamento` : ""}`,
  [recap.volume > 0 && `${recap.volume.toLocaleString("it-IT", { useGrouping: "always" })} kg sollevati`, `${recap.sets} serie`, recap.reps > 0 && `${recap.reps} ripetizioni`, durationText].filter(Boolean).join(" · "),
  "",
  ...recap.exercises.map(r => `${r.count} × ${r.name}: ${r.bestText}${r.record ? " (record)" : ""}`),
].join("\n");
