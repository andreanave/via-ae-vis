// Sedute svolte viste dal coach (6/12): carico e ripetizioni di ogni serie confrontati con la volta
// precedente in cui l'atleta ha fatto lo stesso esercizio (di solito la settimana prima, stessa seduta).
// "up" = aumentato (verde), "down" = diminuito (rosso), null = uguale o senza confronto.

const nameKey = s => (s.exercise_name || "").trim().toLowerCase();
const cmp = (a, b) => {
  if (a == null || b == null || a === "" || b === "") return null;
  const x = Number(a), y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x === y) return null;
  return x > y ? "up" : "down";
};

// Giudizio sulla serie intera (Nave 21/12: il diario deve colorarsi da solo di verde o rosso). Con carico e
// ripetizioni si confronta il massimale stimato (Epley): più carico e una ripetizione in meno resta un miglioramento
// se il lavoro è salito. Senza carico (corpo libero, elastici) contano le ripetizioni.
const e1rm = (load, reps) => Number(load) * (1 + Number(reps) / 30);
const filled = v => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
export function setVerdict(s, prev) {
  if (!prev) return null;
  if (filled(s.load) && filled(prev.load) && Number(s.load) > 0 && Number(prev.load) > 0 && filled(s.reps) && filled(prev.reps)) {
    const a = e1rm(s.load, s.reps), b = e1rm(prev.load, prev.reps);
    if (Math.abs(a - b) < 0.05) return null;
    return a > b ? "up" : "down";
  }
  if ((s.resistance || prev.resistance) && (s.resistance || "") !== (prev.resistance || "")) return null;
  return cmp(s.reps, prev.reps);
}

/** Conta serie migliorate e peggiorate di una seduta. */
export function workoutVerdicts(trends, sets) {
  let up = 0, down = 0;
  for (const s of sets) { const v = trends.get(s.id)?.verdict; if (v === "up") up += 1; else if (v === "down") down += 1; }
  return { up, down };
}

/** Mappa id della serie → { load, reps, prev } per tutte le serie fatte. */
export function setTrends(workouts, sets) {
  // Gli allenamenti bonus (19/12) non entrano nei confronti con la scheda.
  const day = new Map(workouts.filter(w => !w.bonus).map(w => [w.id, w.performed_on || ""]));
  const done = sets.filter(s => s.done_at && s.kind !== "warmup" && day.has(s.workout_id));
  const out = new Map();
  for (const s of done) {
    const d = day.get(s.workout_id);
    const same = x => (s.session_exercise_id && x.session_exercise_id === s.session_exercise_id) || nameKey(x) === nameKey(s);
    // Ultima seduta precedente con lo stesso esercizio.
    let prevDay = "", prevWorkout = null;
    for (const x of done) {
      const xd = day.get(x.workout_id);
      if (x.workout_id !== s.workout_id && xd < d && xd > prevDay && same(x)) { prevDay = xd; prevWorkout = x.workout_id; }
    }
    if (!prevWorkout) continue;
    const prev = done.find(x => x.workout_id === prevWorkout && same(x) && x.set_index === s.set_index);
    if (!prev) continue;
    out.set(s.id, { load: cmp(s.load, prev.load), reps: cmp(s.reps, prev.reps), verdict: setVerdict(s, prev), prev });
  }
  return out;
}
