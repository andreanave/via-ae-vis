// Scheda letta con l'IA (Nave 21/12) → sedute dell'editor. L'IA trascrive, qui si abbinano gli esercizi alla libreria del
// coach e si rimettono i campi nella forma dell'editor. Diventa sempre una bozza nuova, mai una modifica a quella attiva.
import { BASE_EXERCISES } from "./baseExercises.js";
import { activeOnly, guessEquipment, guessGroup, maybeSame, normalize, similarity } from "./exerciseCatalog.js";
import { applyRows, relabel } from "./programEdit.js";
import { APPROACHES, approachNames } from "./trainingMethods.js";
import { newId } from "./trainingOutbox.js";

// Prima che il testo esca dall'app: via nome dell'atleta, contatti e righe con dati personali o di salute.
const PERSONAL = /^\s*(nome|cognome|atleta|cliente|nato|nata|data di nascita|et[àa]|sesso|altezza|peso( corporeo)?|bmi|telefono|cell(ulare)?|e-?mail|indirizzo|patologi[ae]|infortun[io]|anamnesi|allergi[ae]|farmaci|codice fiscale)\b\s*[:=\-–]/i;
export function redactProgramText(text, fullName = "") {
  const names = String(fullName).split(/\s+/).filter(w => w.length >= 3).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = names.length ? new RegExp(`(?<!\\p{L})(${names.join("|")})(?!\\p{L})`, "giu") : null;
  return String(text || "").split(/\r?\n/).filter(l => !PERSONAL.test(l))
    // Prima i contatti: togliendo il nome da un'e-mail ne resterebbe il pezzo dopo la chiocciola.
    .map(l => l.replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, "").replace(/(?:\+39[\s.]?)?\b3\d{2}[\s.-]?\d{3}[\s.-]?\d{3,4}\b/g, ""))
    .map(l => (re ? l.replace(re, "") : l)).join("\n").trim();
}

// Esercizio della libreria con lo stesso nome a meno di desinenze e parole corte. In dubbio nessun abbinamento.
export function matchExercise(name, catalog) {
  const scored = catalog.filter(ex => !ex.archived_at).map(ex => ({ ex, s: similarity(ex.name, name) })).filter(x => x.s >= 0.75).sort((a, b) => b.s - a.s);
  if (!scored.length || (scored[1] && scored[1].s === scored[0].s && scored[0].s < 1)) return null;
  return scored[0].ex;
}

const approachOf = text => [...APPROACHES, ...approachNames()].find(a => a.toLowerCase() === String(text || "").toLowerCase()) || String(text || "");

/**
 * program (validateProgram) → { name, sessions, matched, total, renamed, missing }. blank() è l'esercizio vuoto dell'editor.
 * renamed: id riga → nome scritto nella scheda, dove la libreria lo chiama in un altro modo.
 * missing: esercizi non in libreria, una voce per nome: { key, name, ids, similar, muscle_group, equipment }.
 */
export function toSessions(program, catalog, blank, bodyweightOf = () => ({})) {
  let matched = 0, total = 0;
  const renamed = {}, missing = new Map();
  const sessions = program.sessions.map(s => {
    const list = s.exercises.map(e => {
      const hit = matchExercise(e.name, catalog);
      total += 1; if (hit) matched += 1;
      const base = { ...blank(), name: hit?.name || e.name, exercise_id: hit?.id || null, ...(hit ? bodyweightOf(hit) : {}) };
      // Serie non scritte: una sola, così il coach vede subito che manca invece di trovare un 3 inventato.
      const rows = (e.rows.length ? e.rows : [{}]).map(r => ({ sets: r.sets || 1, reps: r.reps || "", rir: r.rir || "", tempo: r.tempo || "", ...(r.load ? { load: r.load } : {}) }));
      if (hit && normalize(hit.name) !== normalize(e.name)) renamed[base.id] = e.name;
      if (!hit) {
        const key = normalize(e.name);
        if (!missing.has(key)) {
          missing.set(key, { key, name: e.name, ids: [], similar: maybeSame(activeOnly(catalog), e.name), equipment: guessEquipment(e.name),
            muscle_group: guessGroup(e.name, [...catalog, ...BASE_EXERCISES]) });
        }
        missing.get(key).ids.push(base.id);
      }
      return { ...base, ...applyRows(base, rows), load: approachOf(e.approach) || (base.bodyweight ? "Corpo libero" : ""), rest_seconds: e.rest_seconds, notes: e.notes || "" };
    });
    return { id: newId(), name: s.name, notes: "", exercises: relabel(list, s.exercises.map(e => e.superset)) };
  });
  return { name: program.name || "Scheda importata", sessions, matched, total, renamed, missing: [...missing.values()] };
}

// Scelte sugli esercizi non in libreria (Nave 24/12). choices: { key: "add" | "skip" | id di un esercizio già in libreria }.
// Chi non ha niente di simile parte da «aggiungi»; con un possibile doppione non si sceglie al posto della persona.
export const startChoices = missing => Object.fromEntries(missing.map(m => [m.key, m.similar.length ? "" : "add"]));

/** Righe da inserire in libreria. groups: { key: gruppo muscolare scelto }. ownerId: di chi è la libreria. */
export const newExercises = (missing, choices, groups, ownerId) => missing.filter(m => choices[m.key] === "add").map(m => ({
  owner_id: ownerId, name: m.name, muscle_group: (groups[m.key] ?? m.muscle_group) || null, equipment: m.equipment || null, bodyweight: m.equipment === "Corpo libero" }));

/** Sedute con gli esercizi scelti o appena aggiunti (added: righe tornate dal database) al posto dei nomi letti. */
export function linkExercises({ sessions, missing }, choices, catalog, added, bodyweightOf = () => ({})) {
  const target = new Map();
  for (const m of missing) {
    const ex = choices[m.key] === "add" ? added.find(a => normalize(a.name) === m.key) : catalog.find(c => c.id === choices[m.key]);
    if (ex) for (const id of m.ids) target.set(id, ex);
  }
  return sessions.map(s => ({ ...s, exercises: s.exercises.map(e => {
    const ex = target.get(e.id);
    if (!ex) return e;
    const body = bodyweightOf(ex);
    return { ...e, ...body, name: ex.name, exercise_id: ex.id, load: e.load || (body.bodyweight ? "Corpo libero" : "") };
  }) }));
}
