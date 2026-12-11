import { addDays } from "./checkinMath.js";

// Giorno della settimana (0 = domenica) di una data YYYY-MM-DD.
export const weekdayOf = iso => new Date(`${iso}T12:00:00`).getDay();

// Un giorno è di allenamento se l'atleta l'ha deciso, altrimenti se cade nei giorni della scheda.
export const isTrainingDay = (day, trainingWeekdays = [], overrides = []) => {
  const o = overrides.find(x => x.day === day);
  if (o) return o.kind === "training";
  return trainingWeekdays.includes(weekdayOf(day));
};

const byPosition = sessions => [...sessions].sort((a, b) => a.position - b.position);

// Ordine della rotazione. Di base le sedute in ordine; con programs.rotation (id delle sedute) una seduta può
// ripetersi nella settimana (Toty 10/12: Push, Pull 1, Push, Pull 2, Lower: la Push è una sola e torna il giovedì).
export const rotationSlots = (sessions, program) => {
  const list = byPosition(sessions || []);
  const ids = Array.isArray(program?.rotation) ? program.rotation : [];
  const slots = ids.map(id => list.find(s => s.id === id)).filter(Boolean);
  return slots.length ? slots : list;
};

// Settimana fissa (Nave 11/12, Toty: lun Push, mar Pull 1, gio Push, ven Pull 2, sab Lower): quando la rotazione
// ha tante sedute quanti sono i giorni di allenamento, ogni giorno ha la sua seduta, da lunedì a domenica,
// qualunque cosa sia stata fatta prima. Gli altri casi (Upper/Lower che scorre sui giorni) restano a rotazione.
const MON_FIRST = d => (d + 6) % 7;
const pinnedWeek = program => {
  const ids = Array.isArray(program?.rotation) ? program.rotation : [];
  const weekdays = [...new Set(program?.training_weekdays || [])].sort((a, b) => MON_FIRST(a) - MON_FIRST(b));
  return ids.length && ids.length === weekdays.length ? { ids, weekdays } : null;
};
export const isPinnedWeek = program => Boolean(pinnedWeek(program));
export const pinnedSession = (day, sessions, program) => {
  const week = pinnedWeek(program);
  if (!week) return null;
  const { ids, weekdays } = week;
  const i = weekdays.indexOf(weekdayOf(day));
  if (i === -1) return null;
  return (sessions || []).find(s => s.id === ids[i]) || null;
};

// Sedute completate in ordine cronologico. Le saltate non fanno avanzare la rotazione.
const doneLogs = logs => logs
  .filter(l => l.status === "done")
  .sort((a, b) => (a.performed_on + (a.finished_at || "")).localeCompare(b.performed_on + (b.finished_at || "")));

const sameSession = (slot, log) => slot && (slot.id === log.session_id || (!log.session_id && slot.name === log.session_name));

// Prossima seduta della rotazione (A, B, C, D, A…): quella dopo l'ultima completata. Se la stessa seduta compare
// più volte nella rotazione, le sedute fatte prima dicono a che punto si è (Push dopo Lower = lunedì, dopo Pull 1 = giovedì).
// Il terzo argomento è la scheda (o solo il suo id, come prima).
export const nextSessionIndex = (sessions, logs, programOrId) => {
  const program = programOrId && typeof programOrId === "object" ? programOrId : null;
  const programId = program ? program.id : programOrId;
  const list = rotationSlots(sessions, program);
  if (!list.length) return -1;
  const done = doneLogs(logs.filter(l => !programId || l.program_id === programId));
  if (!done.length) return 0;
  const last = done[done.length - 1];
  let candidates = list.map((s, i) => (sameSession(s, last) ? i : -1)).filter(i => i >= 0);
  if (!candidates.length) {
    const i = list.findIndex(s => s.name === last.session_name);
    if (i === -1) return done.length % list.length;
    candidates = [i];
  }
  for (let k = 1; candidates.length > 1 && k < done.length; k++) {
    const prev = done[done.length - 1 - k];
    const narrowed = candidates.filter(c => sameSession(list[(c - k + list.length * k) % list.length], prev));
    if (!narrowed.length) break;
    candidates = narrowed;
  }
  return (candidates[0] + 1) % list.length;
};

export const nextSession = (sessions, logs, programOrId) => {
  const program = programOrId && typeof programOrId === "object" ? programOrId : null;
  const i = nextSessionIndex(sessions, logs, programOrId);
  return i === -1 ? null : rotationSlots(sessions, program)[i];
};

// Cosa propone l'app per un giorno: riprendere una seduta aperta, allenarsi o riposare.
export const planForDay = ({ day, program, sessions, logs, overrides }) => {
  if (!program || !sessions?.length) return { kind: "none" };
  const today = logs.filter(l => l.performed_on === day);
  const open = today.find(l => l.status === "in_progress");
  if (open) return { kind: "resume", workout: open, session: sessions.find(s => s.id === open.session_id) || null };
  // Più sedute nello stesso giorno: tutte quelle fatte, l'ultima come riferimento.
  const finished = today.filter(l => l.status === "done").sort((a, b) => (a.finished_at || "").localeCompare(b.finished_at || ""));
  if (finished.length) return { kind: "done", workout: finished[finished.length - 1], workouts: finished };
  const skipped = today.find(l => l.status === "skipped");
  const session = pinnedSession(day, sessions, program) || nextSession(sessions, logs, program);
  if (skipped) return { kind: "skipped", workout: skipped, session };
  const training = isTrainingDay(day, program.training_weekdays, overrides);
  if (!training && isPinnedWeek(program)) {
    // Settimana fissa: nel giorno di riposo la «prossima seduta» è quella del prossimo giorno di allenamento.
    for (let n = 1; n <= 7; n++) {
      const next = addDays(day, n);
      if (isTrainingDay(next, program.training_weekdays, overrides)) return { kind: "rest", session: pinnedSession(next, sessions, program) || session };
    }
  }
  return { kind: training ? "training" : "rest", session };
};

// Calendario dei prossimi giorni: ogni giorno di allenamento riceve la seduta successiva della rotazione.
export const upcomingDays = ({ from, days = 14, program, sessions, logs, overrides }) => {
  const list = rotationSlots(sessions, program);
  if (!program || !list.length) return [];
  let i = nextSessionIndex(sessions || [], logs, program);
  const out = [];
  for (let n = 0; n < days; n++) {
    const day = addDays(from, n);
    const doneToday = logs.find(l => l.performed_on === day && l.status === "done");
    if (doneToday) { out.push({ day, kind: "done", session: list.find(s => s.id === doneToday.session_id) || null }); continue; }
    if (logs.some(l => l.performed_on === day && l.status === "skipped")) { out.push({ day, kind: "skipped" }); continue; }
    if (isTrainingDay(day, program.training_weekdays, overrides)) {
      const fixed = pinnedSession(day, sessions, program);
      if (fixed) out.push({ day, kind: "training", session: fixed });
      else { out.push({ day, kind: "training", session: list[i] }); i = (i + 1) % list.length; }
    } else out.push({ day, kind: "rest" });
  }
  return out;
};

// Serie dell'ultima seduta completata in cui compare l'esercizio (stessa riga della scheda o stesso nome).
export const previousSets = ({ exercise, workouts, sets, excludeWorkoutId }) => {
  const done = doneLogs(workouts).filter(w => w.id !== excludeWorkoutId).reverse();
  const name = (exercise.name || "").trim().toLowerCase();
  for (const w of done) {
    // Le serie di riscaldamento aggiunte in seduta non fanno da riferimento per le proposte.
    const mine = sets.filter(s => s.workout_id === w.id && s.kind !== "warmup" && (
      s.session_exercise_id === exercise.id || (s.exercise_name || "").trim().toLowerCase() === name));
    if (mine.length) return { workout: w, sets: [...mine].sort((a, b) => a.set_index - b.set_index) };
  }
  return null;
};

// Prescrizione della singola serie: i dettagli per serie, se presenti, sostituiscono i valori generali.
export const setTarget = (exercise, index) => {
  const d = (exercise.set_details || [])[index] || {};
  return {
    reps: d.reps || exercise.reps || "",
    load: d.load || exercise.load || "",
    rir: d.rir || exercise.rir || "",
    tempo: d.tempo || exercise.tempo || "",
    note: d.note || "",
  };
};

// Valori proposti per una serie: quelli della stessa serie nell'ultima seduta, altrimenti dell'ultima serie fatta.
// Senza storico non propone nulla (l'atleta scrive a mano). Corpo libero senza storico: zavorra 0.
export const suggestedSet = (prev, index, { bodyweight = false } = {}) => {
  const s = prev?.sets?.find(x => x.set_index === index) || prev?.sets?.[prev.sets.length - 1];
  return {
    load: s?.load ?? (bodyweight ? 0 : null),
    reps: s?.reps ?? null,
    // Corpo libero con elastico (Nave 10/12): la resistenza dell'ultima volta, se c'era.
    ...(s?.resistance ? { resistance: s.resistance } : {}),
  };
};

// Intervallo di ripetizioni prescritto: "10", "8-12", "8–12", "8 - 12", "8/12". Testo libero (AMRAP, "max") = nessun intervallo.
export const parseRepRange = text => {
  const m = String(text ?? "").trim().match(/^(\d{1,3})(?:\s*[-–—/]\s*(\d{1,3}))?$/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] === undefined ? a : Number(m[2]);
  return { min: Math.min(a, b), max: Math.max(a, b) };
};

// Ripetizioni fuori dall'intervallo: "low", "high" oppure null. Il valore resta comunque quello scritto.
export const repsOutOfRange = (reps, rangeText) => {
  const range = parseRepRange(rangeText);
  if (!range || reps === null || reps === undefined || reps === "") return null;
  const n = Number(reps);
  if (!Number.isFinite(n)) return null;
  if (n < range.min) return "low";
  if (n > range.max) return "high";
  return null;
};

// Timer di recupero basato sull'orario di fine: resta corretto anche se il telefono sospende la pagina.
export const restRemaining = (endsAt, now = Date.now()) => Math.max(0, Math.ceil((endsAt - now) / 1000));
// Senza recupero prescritto il timer conta in avanti dall'orario di partenza.
export const restElapsed = (startedAt, now = Date.now()) => Math.max(0, Math.floor((now - startedAt) / 1000));
export const formatClock = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

// Raggruppa gli esercizi in blocchi: quelli con la stessa lettera (A1, A2) formano un jump set.
export const groupBlocks = exercises => {
  const blocks = [];
  for (const ex of [...exercises].sort((a, b) => a.position - b.position)) {
    const letter = (ex.group_label || "").match(/^[A-Za-z]+/)?.[0]?.toUpperCase();
    const last = blocks[blocks.length - 1];
    if (letter && last?.letter === letter) last.items.push(ex);
    else blocks.push({ letter: letter || null, items: [ex] });
  }
  return blocks;
};
