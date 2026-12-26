import { repsUnit } from "./timedSets.js";

// Esercizi unilaterali (Nave 19/12 sera): in ogni serie l'arto debole guida, il forte pareggia.
// reps = ripetizioni dell'arto debole, strong = quelle del forte.
// "match": il forte ha fatto di più → pareggia le ripetizioni del debole.
// "rest": il forte ha fatto di meno → recupera di più tra i due arti (arriva stanco).
export const limbCheck = (reps, strong) => {
  if (reps == null || reps === "" || strong == null || strong === "") return null;
  const w = Number(reps), s = Number(strong);
  if (!Number.isFinite(w) || !Number.isFinite(s) || w === s) return null;
  return s > w ? "match" : "rest";
};

export const limbAdvice = (kind, reps) => (kind === "match"
  ? `Il forte ha fatto più del debole: pareggia le ripetizioni del debole, fermati a ${reps}.`
  : kind === "rest" ? "Il forte ha fatto meno del debole: recupera di più tra i due arti." : "");

// Ripetizioni in testo: «9» oppure «9/10» (debole/forte) per gli unilaterali.
export const repsText = s => (s?.reps_strong != null && s.reps_strong !== s.reps ? `${s.reps ?? "—"}/${s.reps_strong}${s.timed ? "\u00a0s" : ""}` : repsUnit(s));
