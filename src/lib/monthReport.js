// Report del mese dell'atleta (Nave 10/12, ispirato a Hevy): allenamenti, durata, volume e serie del mese
// confrontati col mese prima, giorni allenati sul calendario, settimane di fila e distribuzione per zona.
import { AREAS, NO_GROUP, areaOf, normalize } from "./exerciseCatalog.js";

const pad = n => String(n).padStart(2, "0");
export const monthKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
export const shiftMonth = (key, delta) => {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return monthKey(d);
};
export const monthLabel = key => {
  const [y, m] = key.split("-").map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const isWork = s => s.done_at && (s.kind || "work") === "work";
const minutes = w => (w.started_at && w.finished_at ? Math.max(0, Math.round((new Date(w.finished_at) - new Date(w.started_at)) / 60000)) : 0);
export const setVolume = s => (Number(s.load) || 0) * (Number(s.reps) || 0);

// Numeri di un mese: solo le sedute fatte (non saltate, non in corso). untilDay (1-31): conta solo fino a quel giorno,
// per confrontare il mese in corso con lo stesso tratto del mese prima.
export function monthStats(workouts, sets, key, untilDay = 31) {
  const done = workouts.filter(w => w.status === "done" && String(w.performed_on).startsWith(key) && Number(String(w.performed_on).slice(8, 10)) <= untilDay);
  const ids = new Set(done.map(w => w.id));
  const work = sets.filter(s => ids.has(s.workout_id) && isWork(s));
  return {
    workouts: done.length,
    minutes: done.reduce((t, w) => t + minutes(w), 0),
    volume: Math.round(work.reduce((t, s) => t + setVolume(s), 0)),
    sets: work.length,
    days: [...new Set(done.map(w => String(w.performed_on).slice(0, 10)))].sort(),
  };
}

// Lunedì della settimana di una data "YYYY-MM-DD".
const mondayOf = day => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
// Settimane di fila con almeno un allenamento, contando all'indietro dalla settimana di oggi
// (se questa settimana non c'è ancora niente, si parte dalla precedente: la serie non è persa).
export function weeksInARow(workouts, today) {
  const weeks = new Set(workouts.filter(w => w.status === "done").map(w => mondayOf(String(w.performed_on).slice(0, 10))));
  const d = new Date(`${mondayOf(today)}T12:00:00`);
  const key = () => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (!weeks.has(key())) d.setDate(d.getDate() - 7);
  let n = 0;
  while (weeks.has(key())) { n++; d.setDate(d.getDate() - 7); }
  return n;
}

// Serie fatte per zona del corpo, dal gruppo muscolare dell'esercizio nel catalogo (per nome).
export function areaDistribution(workouts, sets, key, catalog) {
  const group = new Map(catalog.map(e => [normalize(e.name), e.muscle_group]));
  const ids = new Set(workouts.filter(w => w.status === "done" && String(w.performed_on).startsWith(key)).map(w => w.id));
  const count = new Map();
  for (const s of sets) {
    if (!ids.has(s.workout_id) || !isWork(s)) continue;
    const area = areaOf(group.get(normalize(s.exercise_name)));
    count.set(area, (count.get(area) || 0) + 1);
  }
  const total = [...count.values()].reduce((a, b) => a + b, 0);
  return [...AREAS.map(a => a.name), NO_GROUP]
    .map(name => ({ name, sets: count.get(name) || 0, share: total ? (count.get(name) || 0) / total : 0 }))
    .filter(r => r.name !== NO_GROUP || r.sets > 0);
}

// Zone con almeno una serie, dalla più allenata; le altre solo per nome, in una riga.
export const splitAreas = areas => ({
  done: areas.filter(a => a.sets > 0).sort((a, b) => b.sets - a.sets),
  none: areas.filter(a => !a.sets).map(a => a.name),
});

// Griglia del calendario del mese, settimane da lunedì: celle vuote prima del giorno 1.
export function monthGrid(key) {
  const [y, m] = key.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  const cells = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${key}-${pad(d)}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}
