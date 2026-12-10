// Palestra dell'atleta (Nave 10/12): cosa c'è in ciascuna palestra, esercizio per esercizio del catalogo del coach.
// marks: Map exercise_id -> true (c'è) | false (non c'è); un esercizio senza segno è "da segnare".

export const gymLabel = gym => (gym ? [gym.name, gym.city].filter(Boolean).join(" · ") : "");

export const marksFrom = rows => new Map((rows || []).map(r => [r.exercise_id, r.available]));

// "si" | "no" | "" per un esercizio (con o senza id: quelli scritti a mano non hanno segno).
export const gymStatus = (marks, exerciseId) => {
  if (!marks || !exerciseId || !marks.has(exerciseId)) return "";
  return marks.get(exerciseId) ? "si" : "no";
};

// Filtro del catalogo per palestra: "si", "no", "da-segnare" oppure "" (tutti).
export function filterByGym(list, marks, which) {
  if (!marks || !which) return list;
  const want = which === "da-segnare" ? "" : which;
  return list.filter(ex => gymStatus(marks, ex.id) === want);
}

// Nella scelta degli esercizi per la scheda: si nascondono solo quelli segnati come assenti.
export const availableOnly = (list, marks) => (marks ? list.filter(ex => gymStatus(marks, ex.id) !== "no") : list);

export const countMarks = (list, marks) => list.reduce((acc, ex) => {
  const s = gymStatus(marks, ex.id);
  acc[s || "da-segnare"] += 1;
  return acc;
}, { si: 0, no: 0, "da-segnare": 0 });

// Tocco su "C'è" / "No": se è già quello, si toglie il segno.
export const nextMark = (current, pressed) => (current === pressed ? "" : pressed);
