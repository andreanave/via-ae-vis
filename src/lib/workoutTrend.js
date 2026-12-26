// Sedute svolte viste dal coach (6/12): carico e ripetizioni di ogni serie confrontati con la volta
// precedente in cui l'atleta ha fatto lo stesso esercizio (di solito la settimana prima, stessa seduta).
// "up" = aumentato (verde), "down" = diminuito (rosso), null = uguale o senza confronto.
import { repsCheck } from "./progression.js";
import { setTarget } from "./trainingRotation.js";

const nameKey = s => (s.exercise_name || "").trim().toLowerCase();
const cmp = (a, b) => {
  if (a == null || b == null || a === "" || b === "") return null;
  const x = Number(a), y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x === y) return null;
  return x > y ? "up" : "down";
};

// Giudizio sulla serie intera (Nave 21/12: il diario deve colorarsi da solo di verde o rosso).
// Più carico è sempre un miglioramento, anche con meno ripetizioni (Nave 24/12: 100 kg × 6 e poi 105 kg × 5 è verde).
// Con meno carico si confronta il massimale stimato (Epley): è un miglioramento solo se le ripetizioni in più lo
// compensano. A parità di carico, e senza carico (corpo libero, elastici), contano le ripetizioni.
const e1rm = (load, reps) => Number(load) * (1 + Number(reps) / 30);
const filled = v => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
export function setVerdict(s, prev) {
  if (!prev) return null;
  if ((s.resistance || prev.resistance) && (s.resistance || "") !== (prev.resistance || "")) return null;
  if (!filled(s.reps) || !filled(prev.reps)) return null;
  const load = cmp(s.load, prev.load), reps = cmp(s.reps, prev.reps);
  // Una serie senza nemmeno una ripetizione non è riuscita, qualunque fosse il carico.
  if (!load || Number(s.reps) === 0) return reps;
  if (load === "up") return "up";
  // Zavorra tolta del tutto: con più ripetizioni i due sforzi non si possono confrontare.
  // Lo stesso nelle serie a tempo: sui secondi il massimale stimato non vale.
  if (Number(s.load) <= 0 || s.timed) return reps === "up" ? null : "down";
  const diff = e1rm(s.load, s.reps) - e1rm(prev.load, prev.reps);
  return Math.abs(diff) < 0.05 ? null : diff > 0 ? "up" : "down";
}

/**
 * Serie fuori dalle ripetizioni richieste (Nave 24/12), a prescindere dal carico: mappa id della serie →
 * { side: "low" | "high", range: "6-8" }. L'intervallo è quello della scheda che valeva quando la seduta è iniziata
 * (versions = program_versions). Restano fuori riscaldamento, serie aggiunte dall'atleta, bonus e serie target in RM.
 */
export function outOfRangeSets(workouts, sets, versions) {
  const out = new Map();
  if (!versions?.length) return out;
  const time = v => Date.parse(v.saved_at);
  const byProgram = new Map();
  for (const v of [...versions].sort((a, b) => time(a) - time(b))) {
    const exercises = new Map((v.snapshot?.sessions || []).flatMap(x => (x.exercises || []).map(e => [e.id, e])));
    byProgram.set(v.program_id, [...(byProgram.get(v.program_id) || []), { at: time(v), exercises }]);
  }
  const byId = new Map(workouts.filter(w => !w.bonus).map(w => [w.id, w]));
  for (const s of sets) {
    const w = byId.get(s.workout_id);
    if (!w || !s.done_at || s.kind === "warmup" || s.extra) continue;
    const known = (byProgram.get(w.program_id) || []).filter(v => v.exercises.has(s.session_exercise_id));
    if (!known.length) continue;
    const start = Date.parse(w.started_at || "") || Date.parse(`${w.performed_on}T23:59:59`);
    // Prima della prima fotografia vale la prima: lo storico della scheda è partito dopo.
    const ex = (known.filter(v => v.at <= start).at(-1) || known[0]).exercises.get(s.session_exercise_id);
    const side = repsCheck(ex, s.set_index, s.reps);
    if (side) out.set(s.id, { side, range: setTarget(ex, s.set_index).reps });
  }
  return out;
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
