// Allenamento bonus come una seduta vera (Nave 19/12 sera): stessa schermata per esercizio, timer e indicazioni,
// ma gli esercizi li sceglie l'atleta uno alla volta. La lista sta nella seduta stessa (workout_logs.exercise_notes._bonus)
// e le serie si legano all'esercizio per nome (set_logs.session_exercise_id resta vuoto: non è una riga della scheda).

const key = name => String(name || "").trim().toLowerCase();
export const DEFAULT_BONUS_REST = 90;
export const DEFAULT_BONUS_SETS = 3;

// Stessa riga della scheda attiva con lo stesso nome, se c'è: da lì prende recupero, ripetizioni, RIR, TUT e note del coach.
const programMatch = (program, name) => {
  for (const s of program?.sessions || []) for (const ex of s.exercises || []) if (key(ex.name) === key(name)) return ex;
  return null;
};

// Lista degli esercizi del bonus: quella salvata, oppure (bonus iniziati prima del 19/12 sera) l'ordine e le serie già scritte.
export const bonusItems = (workout, sets = []) => {
  const notes = workout?.exercise_notes || {};
  const live = Object.values(sets || {}).filter(s => !s.deleted && !s.session_exercise_id && s.exercise_name);
  const saved = Array.isArray(notes._bonus) ? notes._bonus.filter(it => it?.name) : null;
  const names = saved ? saved.map(it => it.name) : [...new Set([...(notes.order || []), ...live.map(s => s.exercise_name)])];
  return names.map(name => {
    const it = saved?.find(x => x.name === name) || { name };
    const used = live.filter(s => key(s.exercise_name) === key(name)).map(s => s.set_index + 1);
    return { ...it, sets: Math.max(1, it.sets || (used.length ? 0 : DEFAULT_BONUS_SETS), ...used) };
  });
};

// Esercizi "di seduta" costruiti dalla lista: hanno la stessa forma di quelli della scheda.
export const bonusExercises = (workout, sets, program) => bonusItems(workout, sets).map((it, position) => {
  const match = programMatch(program, it.name);
  return {
    id: `b-${key(it.name).replace(/[^a-z0-9]+/g, "-")}`, bonus: true, position, name: it.name, sets: it.sets, group_label: "", set_details: [],
    exercise_id: it.exercise_id ?? match?.exercise_id ?? null,
    bodyweight: Boolean(it.bodyweight ?? match?.bodyweight),
    resistance: match?.resistance ?? null,
    rest_seconds: match?.rest_seconds || DEFAULT_BONUS_REST,
    reps: match?.reps || "", rir: match?.rir || "", tempo: match?.tempo || "", load: match?.load || "",
    notes: match?.notes || "", video_url: match?.video_url || null, warmup_sets: match?.warmup_sets || 0,
    unilateral: Boolean(match?.unilateral),
  };
});

// Aggiunge un esercizio scelto dall'atleta (se c'è già, resta dov'è) e restituisce la nuova lista.
export const addBonusItem = (workout, sets, pick, program) => {
  const items = bonusItems(workout, sets);
  if (items.some(it => key(it.name) === key(pick.name))) return items;
  const match = programMatch(program, pick.name);
  return [...items, { name: pick.name.trim(), exercise_id: pick.exercise_id || null, bodyweight: Boolean(pick.bodyweight), sets: match?.sets || DEFAULT_BONUS_SETS }];
};
