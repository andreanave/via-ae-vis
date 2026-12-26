// Volume allenante per gruppo muscolare (Nave 19/12 e 20/12, console del coach): settimana per settimana,
// serie allenanti fatte e ripetizioni totali di ogni gruppo (bicipiti, tricipiti, deltoidi...), dal gruppo
// dell'esercizio nel catalogo (per nome). Contano le sedute fatte, comprese le bonus: è allenamento vero.
// Il riscaldamento non conta e le serie a tempo (plank) contano come serie, non come ripetizioni. Negli unilaterali le ripetizioni sono quelle di un arto (il debole), come nei bilaterali.
import { repsCount } from "./timedSets.js";
import { AREAS, NO_GROUP, normalize } from "./exerciseCatalog.js";
import { addDays, weekEndFor } from "./checkinMath.js";

const isWork = s => s.done_at && (s.kind || "work") === "work";
const ORDER = AREAS.flatMap(a => a.groups);
const rank = g => { const i = ORDER.indexOf(g); return i < 0 ? 999 : i; };

/** Fine delle ultime n settimane (la settimana finisce nel giorno di consegna del report, come nel Report). */
export function weekEnds(today, weekday = 0, n = 12) {
  const last = weekEndFor(today, weekday);
  return Array.from({ length: n }, (_, k) => addDays(last, -7 * (n - 1 - k)));
}

/**
 * Serie e ripetizioni di ogni gruppo muscolare per settimana.
 * Restituisce { weeks: [weekEnd...], groups: [{ group, sets: [n per settimana], reps: [n per settimana] }] },
 * solo i gruppi allenati almeno una volta nel periodo, in ordine di catalogo.
 */
export function groupWeekly({ workouts = [], sets = [], catalog = [], today, weekday = 0, weeks = 12 }) {
  const ends = weekEnds(today, weekday, weeks);
  const first = addDays(ends[0], -6);
  const byName = new Map(catalog.map(e => [normalize(e.name), e.muscle_group || NO_GROUP]));
  const weekOf = new Map();
  for (const w of workouts) {
    if (w.status !== "done" || w.performed_on < first || w.performed_on > ends.at(-1)) continue;
    weekOf.set(w.id, ends.findIndex(end => w.performed_on <= end));
  }
  const acc = new Map();
  for (const s of sets) {
    const i = weekOf.get(s.workout_id);
    if (i === undefined || i < 0 || !isWork(s)) continue;
    const group = byName.get(normalize(s.exercise_name)) || NO_GROUP;
    if (!acc.has(group)) acc.set(group, { group, sets: Array(weeks).fill(0), reps: Array(weeks).fill(0) });
    const r = acc.get(group);
    r.sets[i] += 1; r.reps[i] += repsCount(s);
  }
  const groups = [...acc.values()].sort((a, b) => rank(a.group) - rank(b.group) || a.group.localeCompare(b.group));
  return { weeks: ends, groups };
}

/** Serie allenanti fatte di ogni seduta, per il grafico «Serie allenanti e kcal» del Report. */
export function workoutSetCounts(sets) {
  const out = new Map();
  for (const s of sets) if (isWork(s)) out.set(s.workout_id, (out.get(s.workout_id) || 0) + 1);
  return out;
}
