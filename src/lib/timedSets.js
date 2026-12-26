// Serie a tempo (Nave 26/12): nel plank «30-60 s» il numero scritto in reps sono secondi, non ripetizioni.
// La serie lo dice con timed (lo decide il server dalla scheda, migrazione 20261226150000): i secondi si leggono
// come secondi e restano fuori dal volume in kg e dal conto delle ripetizioni.
import { setTarget } from "./trainingRotation.js";

const TIMED = /^\d+(\s*(s|sec|secondi|"|''|″)?\s*[-–—/]\s*\d+)?\s*(s|sec|secondi|"|''|″)\.?(\s+per\s.*)?$/i;
export const isTimedReps = text => TIMED.test(String(text ?? "").trim());
/** La serie numero index di questo esercizio della scheda si fa a tempo? */
export const isTimedSet = (exercise, index = 0) => isTimedReps(setTarget(exercise, index).reps);

/** Ripetizioni vere della serie: 0 se è a tempo. */
export const repsCount = s => (s.timed ? 0 : Number(s.reps) || 0);
/** Volume della serie, kg × ripetizioni: 0 se è a tempo. */
export const setVolume = s => (Number(s.load) || 0) * repsCount(s);
/** «8» oppure «30 s». */
export const repsUnit = s => `${s?.reps ?? "—"}${s?.timed && s.reps != null ? "\u00a0s" : ""}`;
