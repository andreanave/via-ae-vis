import { setVolume } from "./timedSets.js";

// Storico e grafico di un singolo esercizio (Nave 10/12): sedute completate, serie allenanti (niente riscaldamento).
// Per ogni seduta: serie fatte, serie più pesante, 1RM stimato (Epley) e volume (kg × ripetizioni).

const key = name => String(name || "").trim().toLowerCase();
const n = v => (v === null || v === undefined || v === "" ? null : Number(v));

// Massimale stimato con la formula di Epley; con più di 12 ripetizioni la stima non è affidabile.
export const estimate1RM = (load, reps) => {
  const l = n(load), r = n(reps);
  if (!(l > 0) || !(r > 0) || r > 12) return null;
  return Math.round(l * (1 + r / 30) * 10) / 10;
};

const doneSets = (sets, workout) => sets.filter(s => s.workout_id === workout.id && s.kind !== "warmup"
  && (s.done_at || s.reps != null) && (n(s.reps) > 0 || n(s.load) > 0));

// Esercizi fatti almeno una volta, dal più recente: nome, numero di sedute, ultima data e ultima serie più pesante.
export function exerciseList(workouts, sets) {
  const done = workouts.filter(w => w.status === "done" && !w.bonus).sort((a, b) => b.performed_on.localeCompare(a.performed_on));
  const map = new Map();
  for (const w of done) {
    const seen = new Set();
    for (const s of doneSets(sets, w)) {
      const k = key(s.exercise_name);
      if (!k) continue;
      if (!map.has(k)) map.set(k, { name: s.exercise_name.trim(), count: 0, last: w.performed_on, top: null });
      const e = map.get(k);
      if (!seen.has(k)) { e.count++; seen.add(k); }
      if (e.last === w.performed_on && (!e.top || n(s.load) > n(e.top.load))) e.top = { load: n(s.load), reps: n(s.reps) };
    }
  }
  return [...map.values()];
}

// Storico di un esercizio, dal più vecchio al più recente, con i record.
export function exerciseHistory(workouts, sets, name) {
  const k = key(name);
  const sessions = workouts.filter(w => w.status === "done" && !w.bonus)
    .sort((a, b) => (a.performed_on + (a.finished_at || "")).localeCompare(b.performed_on + (b.finished_at || "")))
    .map(w => {
      const mine = doneSets(sets, w).filter(s => key(s.exercise_name) === k).sort((a, b) => a.set_index - b.set_index)
        .map(s => ({ load: n(s.load), reps: n(s.reps), extra: Boolean(s.extra), timed: Boolean(s.timed) }));
      if (!mine.length) return null;
      const top = mine.reduce((a, b) => ((b.load ?? 0) > (a.load ?? 0) || ((b.load ?? 0) === (a.load ?? 0) && (b.reps ?? 0) > (a.reps ?? 0)) ? b : a));
      const e1rm = Math.max(0, ...mine.map(s => (s.timed ? 0 : estimate1RM(s.load, s.reps) || 0))) || null;
      const volume = mine.reduce((t, s) => t + setVolume(s), 0);
      return { day: w.performed_on, workoutId: w.id, timed: mine.every(s => s.timed), sets: mine, top, e1rm, volume, reps: mine.reduce((t, s) => t + (s.reps || 0), 0) };
    })
    .filter(Boolean);
  const best = (f, cmp = (a, b) => a > b) => sessions.reduce((acc, s) => (f(s) != null && (acc == null || cmp(f(s), f(acc))) ? s : acc), null);
  return {
    sessions,
    records: {
      load: best(s => s.top.load),
      e1rm: best(s => s.e1rm),
      volume: best(s => s.volume || null),
      reps: best(s => Math.max(...s.sets.map(x => x.reps || 0)) || null),
    },
  };
}

// Punti per il grafico: carico massimo, 1RM stimato o volume per seduta.
export const METRICS = [
  { key: "load", label: "Carico", title: "Carico massimo", unit: "kg", pick: s => s.top.load },
  { key: "e1rm", label: "1RM", title: "1RM stimato", unit: "kg", pick: s => s.e1rm },
  { key: "volume", label: "Volume", title: "Volume", unit: "kg", pick: s => s.volume || null },
  { key: "reps", label: "Ripetizioni", title: "Ripetizioni totali", unit: "", pick: s => s.reps || null },
];
export const historyPoints = (sessions, metric) => {
  const m = METRICS.find(x => x.key === metric) || METRICS[0];
  return sessions.map(s => ({ x: s.day, value: m.pick(s) ?? null })).filter(p => p.value !== null && p.value > 0);
};
