import { addDays } from "./checkinMath.js";
import { planForDay } from "./trainingRotation.js";
import { isAlone } from "./soloState.js";

// Allenamento fatto ma non segnato (Nave 22/12): si registra dopo, nel giorno e agli orari giusti.
// La seduta registrata dopo ha exercise_notes._late = true: niente timer e niente «adesso» sulle serie.

const HOUR = 36e5;
const ms = v => { const t = Date.parse(v || ""); return Number.isNaN(t) ? null : t; };

// I giorni passati (oggi compreso), dal più vecchio: cosa era previsto e cosa risulta. Le sedute successive non contano,
// altrimenti quella di oggi cambierebbe la seduta che era prevista ieri.
export const pastDays = ({ today, days = 7, program, sessions, logs, overrides = [] }) =>
  Array.from({ length: days }, (_, i) => addDays(today, i - days + 1)).map(day => {
    const plan = planForDay({ day, program, sessions, logs: logs.filter(l => l.performed_on <= day), overrides });
    if (plan.kind === "done") return { day, kind: "done", session: { id: plan.workout.session_id, name: plan.workout.session_name }, workout: plan.workout };
    return { day, kind: plan.kind === "resume" ? "training" : plan.kind, session: plan.session || null, workout: plan.workout || null };
  });

// Ieri era giorno di allenamento e nel registro non c'è niente: la seduta che manca, altrimenti null.
export const missedYesterday = ({ today, program, sessions, logs, overrides = [] }) => {
  const day = addDays(today, -1);
  if (!program || (program.starts_on && program.starts_on > day)) return null;
  if (logs.some(l => l.performed_on === day)) return null;
  const [entry] = pastDays({ today: day, days: 1, program, sessions, logs, overrides });
  return entry.kind === "training" && entry.session ? entry : null;
};

// Istante del giorno "day" all'ora locale "hh:mm".
export const atTime = (day, hm) => new Date(`${day}T${hm}:00`).toISOString();

// Stesso orario locale, spostato di n giorni (anche a cavallo del cambio d'ora).
export const shiftDays = (iso, n) => {
  if (!iso || !n) return iso ?? null;
  const d = new Date(iso);
  d.setDate(d.getDate() + n);
  return d.toISOString();
};
const dayDiff = (from, to) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 864e5);

// Seduta segnata nel giorno sbagliato: seduta e serie passano al giorno nuovo, agli stessi orari.
export const moveWorkout = (workout, sets, day) => {
  const n = dayDiff(workout.performed_on, day);
  return {
    workout: { performed_on: day, started_at: shiftDays(workout.started_at, n), finished_at: shiftDays(workout.finished_at, n) },
    sets: sets.filter(s => !s.deleted).map(s => ({ ...s, done_at: shiftDays(s.done_at, n) })),
  };
};

// Seduta che si sta compilando a posteriori: registrata dopo, oppure rimasta aperta da un altro giorno.
// Una seduta a cavallo della mezzanotte è ancora dal vivo: conta solo se è iniziata da più di 8 ore.
export const isLate = (workout, today, now = Date.now()) => {
  if (!workout || workout.status !== "in_progress") return false;
  if (workout.exercise_notes?._late) return true;
  const start = ms(workout.started_at);
  return workout.performed_on < today && (start == null || now - start > 8 * HOUR);
};

const lastDone = sets => Math.max(-Infinity, ...sets.filter(s => !s.deleted && s.done_at).map(s => ms(s.done_at) ?? -Infinity));

// Orario di una serie segnata a posteriori: subito dopo l'ultima, così resta l'ordine e non risulta fatta oggi.
export const lateDoneAt = (workout, sets) => {
  const base = Math.max(ms(workout.started_at) ?? ms(`${workout.performed_on}T12:00:00`), lastDone(sets));
  return new Date(base + 1000).toISOString();
};

// Fine della seduta quando non è scritta: adesso, ma per una seduta rimasta aperta da un altro giorno l'ultima serie fatta.
export const closingTime = (workout, sets, today, now = Date.now()) => {
  if (workout.finished_at) return workout.finished_at;
  if (!isLate(workout, today, now)) return new Date(now).toISOString();
  const last = lastDone(sets);
  return Number.isFinite(last) ? new Date(last).toISOString() : workout.started_at || new Date(now).toISOString();
};

const empty = v => v === null || v === undefined || v === "";
const list = ns => (ns.length === 1 ? `serie ${ns[0]}` : `serie ${ns.slice(0, -1).join(", ")} e ${ns[ns.length - 1]}`);

// Cosa manca prima di chiudere (Nave 22/12). blocks: i blocchi della seduta; setsOf(ex): le sue serie registrate;
// videosSent: nomi degli esercizi con il video già segnalato (null = non si sa, non si avvisa).
export const missingItems = ({ blocks, setsOf, videosSent = null, supplements = [] }) => {
  const out = [];
  blocks.forEach((block, at) => block.items.forEach(ex => {
    const sets = setsOf(ex);
    const add = (kind, text) => out.push({ key: `${ex.id}:${kind}`, at, name: ex.name, text });
    const todo = Array.from({ length: ex.sets }, (_, i) => i).filter(i => !sets.find(s => s.set_index === i)?.done_at);
    if (todo.length === ex.sets) add("sets", "nessuna serie segnata");
    else if (todo.length) add("sets", `${list(todo.map(i => i + 1))} da segnare`);
    const done = sets.filter(s => s.done_at && s.kind !== "warmup").sort((a, b) => a.set_index - b.set_index);
    const position = s => done.indexOf(s) + 1 + todo.filter(i => i < s.set_index).length;
    const noReps = done.filter(s => empty(s.reps));
    if (noReps.length) add("reps", `${list(noReps.map(position))} senza ripetizioni`);
    // A corpo libero la zavorra può mancare; la resistenza (elastico) invece si scrive.
    const noLoad = ex.bodyweight ? (ex.resistance ? done.filter(s => empty(s.resistance)) : []) : done.filter(s => empty(s.load));
    if (noLoad.length) add("load", `${list(noLoad.map(position))} senza ${ex.bodyweight ? "resistenza" : "peso"}`);
    if (ex.film && !isAlone() && done.length && videosSent && !videosSent.includes(ex.name)) add("video", "video non ancora segnalato al coach");
  }));
  if (supplements.length) out.push({ key: "supplements", at: null, name: "Integrazione", text: `da spuntare: ${supplements.join(", ")}` });
  return out;
};

// Seduta saltata a metà che torna aperta: le serie già registrate entrano nella coda con il loro id. Senza, da offline
// una serie riscritta avrebbe un id nuovo e il server la rifiuterebbe come doppia.
export function keepSets(outbox, workoutId, sets = []) {
  const queued = outbox.get(workoutId)?.sets || {};
  for (const s of sets) if (s.workout_id === workoutId && !queued[s.id]) outbox.putSet(workoutId, s);
}
