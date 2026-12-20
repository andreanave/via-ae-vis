// Volume allenante per gruppo muscolare (Nave 19/12, console del coach): serie allenanti fatte e kg × ripetizioni
// di ogni gruppo (bicipiti, tricipiti, deltoidi...) in un periodo, dal gruppo dell'esercizio nel catalogo (per nome).
// Contano le sedute fatte, comprese le bonus: è allenamento vero. Il riscaldamento non conta.
import { AREAS, NO_GROUP, normalize } from "./exerciseCatalog.js";
import { setVolume } from "./monthReport.js";
import { addDays } from "./checkinMath.js";

const isWork = s => s.done_at && (s.kind || "work") === "work";
const ORDER = AREAS.flatMap(a => a.groups);
const rank = g => { const i = ORDER.indexOf(g); return i < 0 ? 999 : i; };

/** Righe { group, sets, volume, perWeek } per i gruppi allenati tra from e to (inclusi), in ordine di catalogo. */
export function groupVolume({ workouts = [], sets = [], catalog = [], from, to }) {
  const byName = new Map(catalog.map(e => [normalize(e.name), e.muscle_group || NO_GROUP]));
  const ids = new Set(workouts.filter(w => w.status === "done" && w.performed_on >= from && w.performed_on <= to).map(w => w.id));
  const acc = new Map();
  for (const s of sets) {
    if (!ids.has(s.workout_id) || !isWork(s)) continue;
    const group = byName.get(normalize(s.exercise_name)) || NO_GROUP;
    const r = acc.get(group) || { group, sets: 0, volume: 0 };
    r.sets += 1; r.volume += setVolume(s);
    acc.set(group, r);
  }
  const days = Math.max(1, Math.round((new Date(`${to}T12:00:00`) - new Date(`${from}T12:00:00`)) / 86400000) + 1);
  const weeks = Math.max(1, days / 7);
  return [...acc.values()]
    .map(r => ({ ...r, volume: Math.round(r.volume), perWeek: { sets: r.sets / weeks, volume: r.volume / weeks } }))
    .sort((a, b) => rank(a.group) - rank(b.group) || a.group.localeCompare(b.group));
}

/** Periodo che finisce oggi: ultime n settimane (7 giorni × n). */
export const lastWeeks = (today, n) => ({ from: addDays(today, -7 * n + 1), to: today });

/** Volume totale (kg × rip.) di ogni seduta, per i grafici settimanali. */
export function workoutVolumes(sets) {
  const out = new Map();
  for (const s of sets) if (isWork(s)) out.set(s.workout_id, (out.get(s.workout_id) || 0) + setVolume(s));
  return out;
}
