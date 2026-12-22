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
  // Settimana fissa: una seduta ripetuta si riconosce dal giorno in cui è stata fatta (Push di giovedì = quella del giovedì).
  const week = candidates.length > 1 ? fixedWeek(program, list) : null;
  if (week) {
    const same = candidates.filter(c => week[c] === weekdayOf(last.performed_on));
    if (same.length) candidates = same;
  }
  for (let k = 1; candidates.length > 1 && k < done.length; k++) {
    const prev = done[done.length - 1 - k];
    const narrowed = candidates.filter(c => sameSession(list[(c - k + list.length * k) % list.length], prev));
    if (!narrowed.length) break;
    candidates = narrowed;
  }
  return (candidates[0] + 1) % list.length;
};

// Il giorno è stato segnato come saltato senza recupero (Nave 14/12): è riposo, ma la sua seduta si perde.
const skipRow = (day, overrides) => overrides.find(o => o.day === day && o.source === "skip");

// Settimana fissa: ogni giorno della scheda ha la sua seduta (tante sedute nella rotazione quanti i giorni, lunedì per primo).
const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];
const fixedWeek = (program, list) => {
  const week = MON_FIRST.filter(d => (program?.training_weekdays || []).includes(d));
  return list.length && list.length === week.length ? week : null;
};

// Un giorno passato "consuma" la sua seduta se era di allenamento e non c'è niente nel registro (Nave 14/12, Toty:
// sabato non ha fatto Lower e lunedì l'app gli proponeva Lower, con tutta la settimana traslata). Un allenamento non fatto
// non si recupera per forza: la seduta di quel giorno si perde e la settimana resta com'è. Per recuperarla l'atleta la
// segna come saltata con "La recupero" (il giorno diventa riposo e la seduta passa al prossimo), oppure la fa in un altro giorno.
const consumesSlot = (day, program, logs, overrides) => {
  if (skipRow(day, overrides)) return true;
  if (logs.some(l => l.performed_on === day && (l.status === "done" || l.status === "skipped"))) return false;
  return isTrainingDay(day, program.training_weekdays, overrides);
};

// Indice della seduta del giorno "day". Senza sedute fatte, con la settimana fissa, si parte dal giorno della settimana
// (Toty 11/12, e chi comincia a usare l'app a metà settimana); altrimenti dalla prima. Con sedute fatte decide lo storico,
// più i giorni di allenamento passati da allora senza seduta, che non si recuperano.
const MAX_GAP = 120;
export const startIndex = ({ day, program, sessions, logs, overrides = [] }) => {
  const i = nextSessionIndex(sessions || [], logs, program);
  if (i === -1 || !day || !program) return i;
  const list = rotationSlots(sessions, program);
  const done = doneLogs(logs.filter(l => !program.id || l.program_id === program.id));
  if (!done.length) {
    const week = fixedWeek(program, list);
    if (!week) return i;
    for (let n = 0; n < 14; n++) {
      const d = addDays(day, n);
      if (!isTrainingDay(d, program.training_weekdays, overrides) && !skipRow(d, overrides)) continue;
      const k = week.indexOf(weekdayOf(d));
      return k === -1 ? 0 : k;
    }
    return i;
  }
  let k = i;
  let d = addDays(done[done.length - 1].performed_on, 1);
  for (let n = 0; d < day && n < MAX_GAP; n++, d = addDays(d, 1)) {
    if (consumesSlot(d, program, logs, overrides)) k = (k + 1) % list.length;
  }
  return k;
};

export const nextSession = (sessions, logs, programOrId, { day = null, overrides = [] } = {}) => {
  const program = programOrId && typeof programOrId === "object" ? programOrId : null;
  const i = day && program ? startIndex({ day, program, sessions, logs, overrides }) : nextSessionIndex(sessions, logs, programOrId);
  return i === -1 ? null : rotationSlots(sessions, program)[i];
};

// Cosa propone l'app per un giorno: riprendere una seduta aperta, allenarsi o riposare.
export const planForDay = ({ day, program, sessions, logs, overrides = [] }) => {
  if (!program || !sessions?.length) return { kind: "none" };
  const today = logs.filter(l => l.performed_on === day);
  const open = today.find(l => l.status === "in_progress");
  if (open) return { kind: "resume", workout: open, session: sessions.find(s => s.id === open.session_id) || null };
  // Più sedute nello stesso giorno: tutte quelle fatte, l'ultima come riferimento.
  const finished = today.filter(l => l.status === "done").sort((a, b) => (a.finished_at || "").localeCompare(b.finished_at || ""));
  if (finished.length) return { kind: "done", workout: finished[finished.length - 1], workouts: finished };
  const skipped = today.find(l => l.status === "skipped");
  if (skipped) return { kind: "skipped", workout: skipped, session: nextSession(sessions, logs, program, { day, overrides }) };
  const training = isTrainingDay(day, program.training_weekdays, overrides);
  return { kind: training ? "training" : "rest", session: nextSession(sessions, logs, program, { day, overrides }) };
};

// Calendario dei prossimi giorni: ogni giorno di allenamento riceve la seduta successiva della rotazione.
export const upcomingDays = ({ from, days = 14, program, sessions, logs, overrides = [] }) => {
  const list = rotationSlots(sessions, program);
  if (!program || !list.length) return [];
  let i = startIndex({ day: from, program, sessions, logs, overrides });
  const out = [];
  for (let n = 0; n < days; n++) {
    const day = addDays(from, n);
    const doneToday = logs.find(l => l.performed_on === day && l.status === "done");
    if (doneToday) { out.push({ day, kind: "done", session: list.find(s => s.id === doneToday.session_id) || null }); continue; }
    if (logs.some(l => l.performed_on === day && l.status === "skipped")) {
      // Saltata senza recupero: la sua seduta si perde e i giorni dopo fanno la loro.
      if (skipRow(day, overrides)) i = (i + 1) % list.length;
      out.push({ day, kind: "skipped" });
      continue;
    }
    if (isTrainingDay(day, program.training_weekdays, overrides)) {
      out.push({ day, kind: "training", session: list[i] });
      i = (i + 1) % list.length;
    } else {
      if (skipRow(day, overrides)) i = (i + 1) % list.length;
      out.push({ day, kind: "rest" });
    }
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

// Ultima nota scritta sull'esercizio in una seduta completata (Nave 11/12): la stessa riga della scheda,
// oppure un esercizio con lo stesso nome (la nota è legata alla riga, il nome si ricava dalle serie di quella seduta).
// Si riporta solo nei due allenamenti successivi con quell'esercizio (Nave 22/12), poi sparisce: quella che deve restare
// si tiene fissa. exercise_notes._drop = { esercizio: true } la ferma prima, da quella seduta in poi.
export const NOTE_CARRY = 2;
export const previousNote = ({ exercise, workouts, sets, excludeWorkoutId, dropped = false }) => {
  if (dropped) return null;
  const done = doneLogs(workouts).filter(w => w.id !== excludeWorkoutId).reverse();
  const name = (exercise.name || "").trim().toLowerCase();
  let seen = 0; // allenamenti con questo esercizio fatti dopo la nota
  for (const w of done) {
    if (seen >= NOTE_CARRY) return null;
    const mine = sets.filter(s => s.workout_id === w.id && (s.session_exercise_id === exercise.id
      || (name && (s.exercise_name || "").trim().toLowerCase() === name)));
    const keys = [exercise.id, ...mine.map(s => s.session_exercise_id).filter(Boolean)];
    const notes = w.exercise_notes || {};
    const text = keys.map(k => (typeof notes[k] === "string" ? notes[k].trim() : "")).find(Boolean);
    if (text) return { text, day: w.performed_on, workoutId: w.id, left: NOTE_CARRY - seen };
    if (keys.some(k => notes._drop?.[k])) return null;
    if (mine.some(s => s.done_at !== null)) seen += 1;
  }
  return null;
};

// RIR con più numeri separati da trattini (Nave 13/12): «0-0» vuol dire RIR 0 nella prima serie e RIR 0 nella seconda,
// «1-1-0» RIR 1, 1 e poi 0. Restituisce il RIR della serie numero index (da 0); se i numeri sono meno delle serie,
// le serie in più tengono l'ultimo. Un testo che non è una lista di numeri (es. «RPE 9», «cedimento») resta com'è.
const RIR_LIST = /^\s*\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)+\s*$/;
export const rirParts = rir => (RIR_LIST.test(String(rir || "")) ? String(rir).split(/\s*[-–]\s*/).map(x => x.trim()) : null);
export const rirForSet = (rir, index) => {
  const parts = rirParts(rir);
  if (!parts) return rir || "";
  return parts[Math.min(Math.max(0, index), parts.length - 1)];
};

// Prescrizione della singola serie: i dettagli per serie, se presenti, sostituiscono i valori generali.
// Il RIR a trattini si divide per serie: quello della riga conta le serie della riga, quello dell'esercizio tutte.
export const setTarget = (exercise, index) => {
  const details = exercise.set_details || [];
  const d = details[index] || {};
  let inRow = d.rir && d.row != null ? details.slice(0, index).filter(x => x?.row === d.row).length : index;
  // Un RIR a trattini lungo quanto tutte le serie (es. «1-0» su 1 × 5-7 + 1 × 8-10) vale per l'esercizio intero.
  const parts = rirParts(d.rir);
  if (parts && parts.length === Number(exercise.sets) && parts.length > details.filter(x => x?.row === d.row).length) inRow = index;
  return {
    reps: d.reps || exercise.reps || "",
    load: d.load || exercise.load || "",
    rir: d.rir ? rirForSet(d.rir, inRow) : rirForSet(exercise.rir, index),
    tempo: d.tempo || exercise.tempo || "",
    // Approccio della riga, se diverso da quello dell'esercizio (Nave 13/12), davanti alla nota della serie.
    note: [d.approach && d.approach !== exercise.load ? d.approach : "", d.note || ""].filter(Boolean).join(" · "),
    approach: d.approach || exercise.load || "",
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
// Timer avviato a mano dall'atleta (conto alla rovescia non ancora finito, oppure cronometro):
// confermare una serie non lo azzera, il tempo continua a scorrere (Nave 11/12).
export const manualRestRunning = (rest, now = Date.now()) => Boolean(rest?.free && (!rest.endsAt || rest.endsAt > now));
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

// Il giorno ha la seduta? Per le voci del check-in che c'entrano solo con l'allenamento (Nave 20/12).
// true = seduta prevista, in corso o fatta (anche in un giorno di riposo); false = riposo, seduta saltata o nessuna scheda;
// null = i dati dell'allenamento non sono ancora arrivati (si chiede tutto, come prima).
export const trainingOn = (day, training) => {
  if (!training || (training.loading && !training.program)) return null;
  if (!training.program) return false;
  const kind = planForDay({ day, program: training.program, sessions: training.program.sessions, logs: training.workouts || [], overrides: training.overrides || [] }).kind;
  return ["training", "resume", "done"].includes(kind);
};
