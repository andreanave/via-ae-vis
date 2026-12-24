import { BRISTOL_NONE, FIELD_BY_KEY, bristolList, formatClock, formatDuration } from "./checkinFields.js";

// Date in formato YYYY-MM-DD, calcolate a mezzogiorno per evitare problemi di ora legale.
const toDate = iso => new Date(`${iso}T12:00:00`);
const toIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (iso, n) => { const d = toDate(iso); d.setDate(d.getDate() + n); return toIso(d); };

// Fine della settimana del check-in: il prossimo giorno "weekday" (0 = domenica) a partire da oggi incluso.
export const weekEndFor = (todayIso, weekday) => {
  const d = toDate(todayIso);
  const diff = (weekday - d.getDay() + 7) % 7;
  return addDays(todayIso, diff);
};

// Settimanale da chiedere (Nave 13/12): si chiede la sera dell'ultimo giorno della settimana (dalle 17) e, se non
// è fatto, resta in dashboard i giorni dopo (il lunedì mattina è il primo giorno utile) finché non viene inviato.
// Restituisce la fine della settimana da chiedere adesso: quella in corso la sera dell'ultimo giorno, altrimenti
// l'ultima finita. Chi decide se mostrarla (inviata, con dati o in bozza) è useAthleteDay.
export const EVENING_HOUR = 17;
export const dueWeekEnd = (todayIso, weekday, hour = new Date().getHours()) => {
  const end = weekEndFor(todayIso, weekday);
  if (end === todayIso && hour >= EVENING_HOUR) return end;
  return addDays(end, -7);
};

// I sette giorni che compongono la settimana che termina in weekEnd.
export const weekDays = weekEnd => Array.from({ length: 7 }, (_, i) => addDays(weekEnd, i - 6));

const isPresent = v => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0) && !(typeof v === "number" && Number.isNaN(v));

// Valore giornaliero di un campo, guardando mattino e sera (il mattino ha la precedenza).
export const dailyValue = (entriesOfDay = {}, key) => {
  // Bristol: le evacuazioni segnate al mattino e alla sera si sommano.
  if (FIELD_BY_KEY[key]?.type === "bristol") {
    const cells = ["morning", "evening"].map(m => entriesOfDay[m]?.values?.[key]).filter(c => c && isPresent(c.v));
    if (!cells.length) return null;
    const list = cells.flatMap(c => bristolList(c.v));
    return { ...cells[0], v: list.length ? list : BRISTOL_NONE };
  }
  // Note a parole (Nave 19/12): quelle scritte al mattino e alla sera si tengono tutte, prima vinceva il mattino
  // e le note della sera sparivano dal settimanale.
  if (FIELD_BY_KEY[key]?.type === "text") {
    const cells = ["morning", "evening"].map(m => entriesOfDay[m]?.values?.[key]).filter(c => c && isPresent(c.v));
    if (cells.length < 2) return cells[0] || null;
    const log = cells.flatMap(c => (Array.isArray(c.log) ? c.log : [{ at: null, text: String(c.v) }]));
    return { ...cells[0], v: log.map(n => n.text).join("\n"), log };
  }
  for (const moment of ["morning", "evening"]) {
    const cell = entriesOfDay[moment]?.values?.[key];
    if (cell && isPresent(cell.v)) return cell;
  }
  return null;
};

const round = (value, step = 0.1) => {
  const decimals = step >= 1 ? 0 : String(step).split(".")[1]?.length || 1;
  return Number(value.toFixed(Math.min(decimals, 2)));
};

// Aggregato di un campo sui giorni della settimana. Uno zero inserito è un valore valido.
// entriesByDay = { "2026-11-23": { morning: {values}, evening: {values} }, ... }
export const aggregateField = (key, days, entriesByDay) => {
  const field = FIELD_BY_KEY[key];
  const sources = [];
  for (const day of days) {
    const cell = dailyValue(entriesByDay[day], key);
    if (cell) sources.push({ day, value: cell.v, source: cell.source || "manual", edited: Boolean(cell.edited), ...(cell.names ? { names: cell.names } : {}) });
  }
  if (!field || field.agg === "none" || field.type === "text") {
    // Le note di testo possono essere più d'una al giorno (cell.log): si contano le note, non i giorni.
    const notes = field?.type === "text"
      ? days.reduce((n, d) => { const c = dailyValue(entriesByDay[d], key); return n + (c ? Math.max(1, c.log?.length || 0) : 0); }, 0)
      : undefined;
    return { key, value: null, count: field?.type === "text" ? notes : sources.length, days: sources.length, sources };
  }
  // Bristol: ogni evacuazione conta (un giorno con tipi 4 e 6 vale due valori); "none" non entra nella media.
  const numbers = field.type === "bristol"
    ? sources.flatMap(s => bristolList(s.value))
    : sources.map(s => Number(s.value)).filter(n => Number.isFinite(n));
  if (numbers.length === 0) {
    // Sedute: se il registro è stato letto e non ce ne sono, è uno zero vero (non un dato mancante).
    if (key === "workouts_done" && entriesByDay?.[WORKOUTS_OK]) return { key, value: 0, raw: 0, count: 0, days: 0, sources };
    // Bristol "nessuna" segnata è una risposta: la media resta vuota ma si sa che i giorni sono compilati.
    return { key, value: null, count: 0, days: sources.length, none: field.type === "bristol" ? sources.length : 0, sources,
      unavailable: key === "workouts_done" && entriesByDay?.[WORKOUTS_FAILED] ? true : undefined };
  }
  // Orari: media "in tondo", così 23:30 e 0:30 fanno mezzanotte e non mezzogiorno.
  if (field.agg === "clock") {
    const [x, y] = numbers.reduce(([a, b], h) => [a + Math.cos((h / 12) * Math.PI), b + Math.sin((h / 12) * Math.PI)], [0, 0]);
    const raw = (((Math.atan2(y, x) / Math.PI) * 12) + 24) % 24;
    return { key, value: round(raw, 0.01), raw, count: numbers.length, days: sources.length, sources };
  }
  const total = numbers.reduce((a, b) => a + b, 0);
  const raw = field.agg === "sum" ? total : total / numbers.length;
  return { key, value: round(raw, field.round ?? field.step ?? (field.type === "scale" ? 0.1 : 1)), raw, count: numbers.length, days: sources.length, sources };
};

// Risposte a scelta (sì o no, elenco del coach) date nei giorni: quante volte ognuna, dalla più frequente a parità
// d'ordine del campo. [{ k, label, n }]
export const choiceCounts = (key, days, entriesByDay) => {
  const field = FIELD_BY_KEY[key];
  if (field?.type !== "choice") return [];
  const n = {};
  for (const d of days) { const c = dailyValue(entriesByDay[d], key); if (c) n[c.v] = (n[c.v] || 0) + 1; }
  const order = Object.keys(field.options || {});
  return Object.keys(n).sort((a, b) => n[b] - n[a] || order.indexOf(a) - order.indexOf(b)).map(k => ({ k, label: field.options?.[k] || k, n: n[k] }));
};
export const choiceText = counts => counts.map(c => `${c.label} ${c.n}`).join(" · ");

// Come si legge una scelta in una settimana: quante volte nei giorni, altrimenti la risposta data nel settimanale.
export const choiceWeek = (key, days, entriesByDay, answer) => choiceText(choiceCounts(key, days, entriesByDay))
  || (isPresent(answer) ? FIELD_BY_KEY[key]?.options?.[answer] || String(answer) : "");

// Settimanale di una settimana. Se il coach ha cambiato il giorno del resoconto, quelli già inviati finiscono in un altro
// giorno: vale quello che cade dentro la settimana, così non spariscono dal report.
export const weeklyFor = (weeklies, end) => weeklies.find(w => w.week_end === end)
  || weeklies.filter(w => w.week_end < end && w.week_end > addDays(end, -7)).sort((a, b) => (a.week_end < b.week_end ? 1 : -1))[0];

// Valore usato nel resoconto: la correzione dell'atleta se c'è, altrimenti quello calcolato.
export const resolveWeeklyValue = (aggregate, override) => {
  if (override && isPresent(override.v)) {
    return { value: override.v, origin: "override", computed: aggregate?.value ?? null, count: aggregate?.count ?? 0 };
  }
  if (aggregate && aggregate.value !== null) {
    return { value: aggregate.value, origin: "computed", computed: aggregate.value, count: aggregate.count };
  }
  return { value: null, origin: "missing", computed: null, count: 0 };
};

// Campi obbligatori ancora vuoti, nell'ordine del modulo.
export const missingRequired = (weeklyConfig, resolvedByKey, answers = {}) =>
  weeklyConfig
    .filter(w => w.required)
    .filter(w => {
      const field = FIELD_BY_KEY[w.key];
      // Una scelta già data nei giorni (sì o no…) è già una risposta: nel settimanale si vede il conteggio.
      if (field?.type === "choice" && resolvedByKey[w.key]?.aggregate?.count) return false;
      if (field?.type === "text" || field?.type === "choice") return !isPresent((answers[w.key] ?? "").toString().trim());
      return !isPresent(resolvedByKey[w.key]?.value);
    })
    .map(w => w.key);

// Sedute fatte (workout_logs con status done) come valore giornaliero "workouts_done", così il
// settimanale e il coach contano gli allenamenti senza che l'atleta li scriva (vocale Nave 5/12).
// Il valore entra nella riga della sera solo in memoria: non si salva in daily_entries.
// Segni sul risultato di loadEntries/groupEntries: registro sedute letto (assenza = 0) o lettura fallita.
export const WORKOUTS_OK = Symbol("workoutsOk");
export const WORKOUTS_FAILED = Symbol("workoutsFailed");
export const withWorkouts = (rows, workouts = []) => {
  const perDay = {};
  const names = {};
  for (const w of workouts || []) {
    if (w.status !== "done" || !w.performed_on) continue;
    perDay[w.performed_on] = (perDay[w.performed_on] || 0) + 1;
    // Quali sedute (Nave 21/12): nel settimanale si vedono per nome, non solo contate.
    (names[w.performed_on] = names[w.performed_on] || []).push(`${(w.session_name || "").trim() || "Seduta"}${w.bonus ? " (bonus)" : ""}`);
  }
  const out = (rows || []).map(r => r);
  for (const [day, n] of Object.entries(perDay)) {
    const i = out.findIndex(r => r.day === day && r.moment === "evening");
    const cell = { v: n, source: "training", names: names[day] };
    if (i >= 0) out[i] = { ...out[i], values: { ...(out[i].values || {}), workouts_done: cell } };
    else out.push({ day, moment: "evening", values: { workouts_done: cell }, status: "draft", synthetic: true });
  }
  out[workouts === null ? WORKOUTS_FAILED : WORKOUTS_OK] = true;
  return out;
};

// Raggruppa le righe di daily_entries per giorno e momento.
export const groupEntries = rows => {
  const out = {};
  if (rows?.[WORKOUTS_OK]) out[WORKOUTS_OK] = true;
  if (rows?.[WORKOUTS_FAILED]) out[WORKOUTS_FAILED] = true;
  for (const r of rows || []) {
    out[r.day] = out[r.day] || {};
    out[r.day][r.moment] = r;
  }
  return out;
};

// Testo informativo breve sull'andamento, basato solo sui dati (il coach può riscriverlo).
export const formatNumber = (value, field) => {
  if (value === null || value === undefined || value === "") return "—";
  if (field?.format === "duration") return formatDuration(value);
  if (field?.format === "clock") return formatClock(value);
  if (field?.type === "bristol" && (Array.isArray(value) || value === BRISTOL_NONE)) {
    const list = bristolList(value);
    return list.length ? list.join(" · ") : "Nessuna";
  }
  if (field?.type === "choice") return field.options?.[value] || String(value);
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const decimals = field?.type === "scale" ? 1 : (field?.round ?? field?.step ?? 1) < 1 ? 1 : 0;
  return n.toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: decimals, useGrouping: "always" });
};
