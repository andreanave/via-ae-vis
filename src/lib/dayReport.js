// Report della giornata a raccolta (vocale Nave 5/12): niente check-in di mattina e di sera da inviare,
// ma un elenco di voci che si riempie durante il giorno.
// - Voci a numero (peso, sonno, passi, scale): un valore al giorno, si corregge quando si vuole.
// - Voci a parole (note): si aggiungono più volte, ognuna con la sua ora.
// I dati restano nelle righe di daily_entries (mattino/sera), così medie, settimanale e coach non cambiano:
// ogni voce si salva nella riga del momento in cui il coach l'ha messa.
import { FIELD_BY_KEY, askedOn, bristolList, formatClock, formatDuration } from "./checkinFields.js";
import { dailyKeys, hasAnswer } from "./reportWeek.js";

export const isMulti = field => field?.type === "text";

// Voci del giorno, con il momento (riga) in cui si salvano.
// Le evacuazioni al giorno si contano dalle schede di Bristol: se c'è Bristol, la voce col numero non si chiede.
// day.training (Nave 20/12): true = giorno con la seduta, false = riposo o seduta saltata, null = non si sa.
// Le voci che non c'entrano con quel giorno (il piacere di allenarsi a riposo) non si chiedono e non servono
// per dare il momento per fatto; se però hanno già una risposta restano, per non nascondere un dato scritto.
export const dayFields = (config, day = {}) => {
  const keys = dailyKeys(config);
  const rows = day.rows || [];
  const asked = keys
    .filter(key => !(key === "bowel_frequency" && keys.includes("bristol")))
    .filter(key => askedOn(FIELD_BY_KEY[key], day.training) || rows.some(r => present(r.values?.[key]?.v) || isSkipped(r.values?.[key])))
    .map(key => {
      const moment = (config?.morning || []).includes(key) ? "morning" : "evening";
      const required = Boolean(config?.requiredDaily?.[moment]?.includes(key));
      return {
        key,
        field: FIELD_BY_KEY[key],
        moment,
        required,
        // Le voci a parole (note, attività non sportiva, disturbi) sono facoltative (revisione 6/12):
        // vuote non lasciano il check-in incompleto e non tornano tra le cose da fare. Se però il coach le ha
        // rese obbligatorie contano come le altre, come già fanno i promemoria.
        // Nel check-in breve anche le evacuazioni si segnano solo quando capita.
        optional: (isMulti(FIELD_BY_KEY[key]) || (Boolean(config?.short) && key === "bristol")) && !required,
      };
    });
  // Voci aggiunte a mano dall'atleta (chi è seguito solo per l'alimentazione): compaiono nel giorno in cui le ha compilate.
  return [...asked, ...extraFields(config).filter(f => rows.some(r => hasAnswer(r.values?.[f.key])))];
};

export const extraFields = config => (config?.extras || [])
  .map(x => ({ ...x, field: FIELD_BY_KEY[x.key], required: false, optional: true, extra: true }));

// Voci del flusso di un momento (Mattino o Fine giornata), comprese le facoltative, nell'ordine dell'elenco.
export const flowKeys = (fields, moment) => fields.filter(f => f.moment === moment).map(f => f.key);

export const MOMENT_TITLES = { morning: "Mattino", evening: "Fine giornata" };

const present = v => !(v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0));

// Voce saltata solo per quel giorno (Nave 13/12: «stamattina non mi sono pesato»): niente valore, quindi
// non entra in medie e grafici, ma il momento risulta compilato e la voce non torna tra le cose da fare.
export const SKIPPED = "skipped";
export const isSkipped = cell => Boolean(cell && cell.status === SKIPPED && !present(cell.v));
export const skipValue = cell => ({ v: null, status: SKIPPED, source: cell?.source || "manual" });
const answeredCell = cell => present(cell?.v) || isSkipped(cell);

// Cella della voce oggi (dalla riga del suo momento, o dall'altra se il coach ha spostato la voce).
export const cellOf = (rows, key, moment) => {
  const own = rows.find(r => r.moment === moment)?.values?.[key];
  if (own && (present(own.v) || isSkipped(own) || own.log)) return own;
  return rows.find(r => r.moment !== moment)?.values?.[key] || null;
};

// Note di una voce a parole: dal registro se c'è, altrimenti il testo vecchio come nota senza ora.
export const notesOf = cell => {
  if (!cell) return [];
  if (Array.isArray(cell.log)) return cell.log;
  return present(cell.v) ? [{ at: null, text: String(cell.v) }] : [];
};

// Senza orari (Nave 19/12: «non è necessario che compaiano gli orari delle note»).
const joinNotes = log => log.map(n => n.text).join("\n");

// Aggiunge una nota; at = "HH:MM".
export const addNote = (cell, text, at) => {
  const t = String(text || "").trim();
  if (!t) return cell;
  const log = [...notesOf(cell), { at, text: t }];
  return { ...(cell || {}), v: joinNotes(log), log, source: cell?.source || "manual" };
};

export const removeNote = (cell, index) => {
  const log = notesOf(cell).filter((_, i) => i !== index);
  return log.length ? { ...cell, v: joinNotes(log), log } : null;
};

// Cambia il testo di una nota già scritta (Nave 19/12: «scrivi la nota, dai l'ok, puoi modificarla»).
export const replaceNote = (cell, index, text) => {
  const t = String(text || "").trim();
  if (!t) return removeNote(cell, index);
  const log = notesOf(cell).map((n, i) => (i === index ? { ...n, text: t } : n));
  return { ...cell, v: joinNotes(log), log };
};

// Valore singolo; null toglie la risposta.
export const setValue = (cell, v) => {
  if (!present(v)) return null;
  const changed = cell && JSON.stringify(cell.v) !== JSON.stringify(v);
  return { v, source: cell?.source || "manual", edited: Boolean(cell?.edited || (changed && cell?.source && cell.source !== "manual")) };
};

// Valori aggiornati della riga del momento dopo aver cambiato una voce.
export const nextRowValues = (rowValues, key, cell) => {
  const out = { ...(rowValues || {}) };
  if (cell) out[key] = cell; else delete out[key];
  return out;
};

// Quante voci obbligatorie hanno una risposta: per i giorni della settimana (percentuale) e per il riepilogo.
// moment: solo quelle del mattino o della fine giornata. done = tutte le obbligatorie compilate.
export const dayProgress = (config, rows, moment = null, training = null) => {
  const fields = dayFields(config, { training, rows }).filter(f => !f.optional && (!moment || f.moment === moment));
  const answered = fields.filter(f => answeredCell(cellOf(rows, f.key, f.moment))).length;
  return { answered, total: fields.length, pct: fields.length ? Math.round((answered / fields.length) * 100) : 0,
    done: fields.length > 0 && answered === fields.length };
};

// Testo breve del valore per la riga dell'elenco.
export const shortValue = (field, cell, format) => {
  if (isSkipped(cell)) return field?.key === "weight" ? "Non pesato oggi" : "Saltata oggi";
  if (!cell || !present(cell.v)) return null;
  if (isMulti(field)) { const n = notesOf(cell).length; return `${n} ${n === 1 ? "nota" : "note"}`; }
  if (field.type === "choice") return field.options?.[cell.v] || String(cell.v);
  if (field.type === "bristol") { const l = bristolList(cell.v); return l.length ? `${l.length} · tipo ${l.join(", ")}` : "Nessuna"; }
  if (field.type === "scale") return `${String(cell.v).replace(".", ",")} / ${field.max}`;
  if (field.format === "duration") return formatDuration(cell.v);
  if (field.format === "clock") return formatClock(cell.v);
  const text = format ? format(cell.v, field) : String(cell.v);
  return field.unit ? `${text} ${field.unit}` : text;
};

export const nowHm = (d = new Date()) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
