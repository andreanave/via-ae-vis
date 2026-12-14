import { shiftRows } from "./dayShift.js";

// Spostare e saltare i giorni di allenamento dalla striscia "Prossimi giorni" (Nave 11/12).
// Le sedute seguono la rotazione della scheda: spostare vuol dire cambiare quali giorni sono di allenamento,
// e l'ordine delle sedute resta quello del coach. Le righe sono scelte a mano (source "manual").
const row = (athleteId, day, kind) => ({ athlete_id: athleteId, day, kind, day_type: null, like_day: null, source: "manual", prev: null });

// Sposta l'allenamento da un giorno a un giorno di riposo.
export const moveRows = ({ athleteId, from, to }) => [row(athleteId, from, "rest"), row(athleteId, to, "training")];

// Un giorno di riposo diventa di allenamento; con from, quel giorno di allenamento diventa riposo (si scambiano).
export const trainHereRows = ({ athleteId, day, from = null }) => [row(athleteId, day, "training"), ...(from ? [row(athleteId, from, "rest")] : [])];

// Seduta saltata (anomalia): il giorno diventa riposo, anche per l'alimentazione.
// "drop" (Nave 14/12, il predefinito): non la recupero, la seduta di quel giorno si perde e la settimana resta com'è
// (riga con source "skip").
// "slide": la recupero, le sedute scalano sui giorni di allenamento che ci sono già (la seduta saltata passa al prossimo).
// "shift": tutta la settimana si sposta di un giorno, come "Salto l'allenamento di oggi".
export const skipRows = ({ athleteId, day, mode, weekdays, overrides }) =>
  mode === "shift" ? shiftRows({ athleteId, today: day, weekdays, overrides })
    : mode === "drop" ? [{ ...row(athleteId, day, "rest"), source: "skip" }]
    : [row(athleteId, day, "rest")];

// Seduta saltata da registrare: resta nel registro con la nota, il coach la vede, la rotazione non avanza.
export const skippedLog = ({ id, athleteId, programId, day, session, note, now = new Date().toISOString() }) => ({
  id, athlete_id: athleteId, program_id: programId, session_id: session?.id || null, session_name: session?.name || "Seduta",
  performed_on: day, status: "skipped", notes: note.trim(), started_at: now, finished_at: now,
});

// Le righe nuove prendono il posto di quelle dello stesso giorno: serve per l'anteprima della settimana.
export const withRows = (overrides, rows) => [...(overrides || []).filter(o => !rows.some(r => r.day === o.day)), ...rows];

const WEEKDAYS = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
export const dayLabel = iso => { const d = new Date(`${iso}T12:00:00`); return `${WEEKDAYS[d.getDay()]} ${d.getDate()}`; };
// Lunedì per primo, come in palestra.
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const weekdaysLabel = days => WEEK_ORDER.filter(d => (days || []).includes(d)).map(d => WEEKDAYS[d]).join(", ") || "nessuno";
