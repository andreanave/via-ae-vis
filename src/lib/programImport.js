// Scheda letta con l'IA (Nave 21/12) → sedute dell'editor. L'IA trascrive, qui si abbinano gli esercizi alla libreria del
// coach e si rimettono i campi nella forma dell'editor. Diventa sempre una bozza nuova, mai una modifica a quella attiva.
import { similarity } from "./exerciseCatalog.js";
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

/** program (validateProgram) → { name, sessions, matched, total }. blank() è l'esercizio vuoto dell'editor. */
export function toSessions(program, catalog, blank, bodyweightOf = () => ({})) {
  let matched = 0, total = 0;
  const sessions = program.sessions.map(s => {
    const list = s.exercises.map(e => {
      const hit = matchExercise(e.name, catalog);
      total += 1; if (hit) matched += 1;
      const base = { ...blank(), name: hit?.name || e.name, exercise_id: hit?.id || null, ...(hit ? bodyweightOf(hit) : {}) };
      // Serie non scritte: una sola, così il coach vede subito che manca invece di trovare un 3 inventato.
      const rows = (e.rows.length ? e.rows : [{}]).map(r => ({ sets: r.sets || 1, reps: r.reps || "", rir: r.rir || "", tempo: r.tempo || "", ...(r.load ? { load: r.load } : {}) }));
      return { ...base, ...applyRows(base, rows), load: approachOf(e.approach) || (base.bodyweight ? "Corpo libero" : ""), rest_seconds: e.rest_seconds, notes: e.notes || "" };
    });
    return { id: newId(), name: s.name, notes: "", exercises: relabel(list, s.exercises.map(e => e.superset)) };
  });
  return { name: program.name || "Scheda importata", sessions, matched, total };
}
