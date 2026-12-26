// «Dall'ultima visita» (Nave 11/12): cosa è successo dall'ultima volta che il coach ha aperto la scheda
// dell'atleta. Funzione pura: record, peso, note, sedute fatte e saltate, check-in arrivati.
import { bestSet } from "./workoutRecap.js";

const key = s => String(s || "").trim().toLowerCase();
const num = v => (v === null || v === undefined || v === "" ? null : Number(v));
const work = (sets, w) => sets.filter(s => s.workout_id === w.id && s.kind !== "warmup" && (num(s.reps) > 0 || num(s.load) > 0));

// since: ISO (timestamp) dell'ultima visita. sinceDay: il giorno corrispondente (YYYY-MM-DD).
export function sinceVisit({ since, workouts = [], sets = [], entries = [], weeklies = [] }) {
  if (!since) return null;
  const sinceDay = since.slice(0, 10);
  const after = w => (w.finished_at || w.synced_at || `${w.performed_on}T23:59:59Z`) > since;
  const ordered = [...workouts].sort((a, b) => a.performed_on.localeCompare(b.performed_on) || String(a.finished_at || "").localeCompare(String(b.finished_at || "")));
  const fresh = ordered.filter(after);
  const done = fresh.filter(w => w.status === "done");
  const skipped = fresh.filter(w => w.status === "skipped").map(w => ({ day: w.performed_on, name: w.session_name || "Seduta", note: (w.notes || "").trim() }));

  // Record: il carico più alto mai fatto su quell'esercizio, battuto in una seduta nuova.
  const max = new Map();
  const records = [];
  for (const w of ordered.filter(x => x.status === "done")) {
    const byEx = new Map();
    for (const s of work(sets, w)) {
      const k = key(s.exercise_name);
      if (!k) continue;
      if (!byEx.has(k)) byEx.set(k, []);
      byEx.get(k).push(s);
    }
    for (const [k, list] of byEx) {
      const best = bestSet(list);
      const load = num(best?.load) || 0;
      const prev = max.get(k);
      if (after(w) && prev !== undefined && load > 0 && load > prev) {
        records.push({ name: best.exercise_name.trim(), load, reps: num(best.reps), ...(best.timed && { timed: true }), day: w.performed_on, before: prev });
      }
      if (prev === undefined || load > prev) max.set(k, load);
    }
  }

  // Peso: l'ultimo prima della visita e l'ultimo dopo.
  const weights = entries.map(e => ({ day: e.day, v: num(e.values?.weight?.v) })).filter(e => e.v > 0).sort((a, b) => a.day.localeCompare(b.day));
  const before = weights.filter(e => e.day < sinceDay).at(-1);
  const now = weights.filter(e => e.day >= sinceDay).at(-1);
  const weight = now ? { from: before?.v ?? null, to: now.v, day: now.day, diff: before ? Math.round((now.v - before.v) * 10) / 10 : null } : null;

  // Note dell'atleta: a fine seduta e sulle serie.
  const notes = [
    ...done.filter(w => (w.notes || "").trim()).map(w => ({ day: w.performed_on, where: w.session_name || "Seduta", body: w.notes.trim() })),
    ...done.flatMap(w => sets.filter(s => s.workout_id === w.id && (s.note || "").trim())
      .map(s => ({ day: w.performed_on, where: (s.exercise_name || "").trim() || w.session_name, body: s.note.trim() }))),
  ];
  const checkins = weeklies.filter(w => w.status === "confirmed" && (w.confirmed_at || "") > since).map(w => w.week_end);

  const empty = !done.length && !skipped.length && !records.length && !weight && !notes.length && !checkins.length;
  return { done: done.length, skipped, records, weight, notes, checkins, empty };
}

// «ieri alle 18:20», «lunedì», «3 dicembre».
export function visitLabel(since, nowDate = new Date()) {
  if (!since) return "";
  const d = new Date(since);
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(nowDate) - day(d)) / 864e5);
  const time = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  if (days <= 0) return `oggi alle ${time}`;
  if (days === 1) return `ieri alle ${time}`;
  if (days < 7) return d.toLocaleDateString("it-IT", { weekday: "long" });
  return d.toLocaleDateString("it-IT", { day: "numeric", month: "long" });
}
