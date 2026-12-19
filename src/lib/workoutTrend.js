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
    out.set(s.id, { load: cmp(s.load, prev.load), reps: cmp(s.reps, prev.reps), prev });
  }
  return out;
}
