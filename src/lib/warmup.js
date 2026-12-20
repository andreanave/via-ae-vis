// Riscaldamento calcolato dal carico allenante (vocale 30/11): "se l'ultima volta hai fatto 80 kg e hai
// due serie di riscaldamento, fai 50 kg per 8 e 65 kg per 4". Percentuali crescenti, ripetizioni decrescenti,
// carichi arrotondati a 2,5 kg e mai sotto il bilanciere vuoto (20 kg) quando il carico lo permette.
const LADDERS = {
  1: [[0.6, 6]],
  2: [[0.625, 8], [0.81, 4]],
  3: [[0.45, 10], [0.65, 6], [0.82, 3]],
  4: [[0.4, 10], [0.55, 6], [0.7, 4], [0.85, 2]],
  5: [[0.4, 10], [0.5, 8], [0.6, 5], [0.75, 3], [0.88, 1]],
};
const round = (kg, step) => Math.round(kg / step) * step;

export function warmupSets(workLoad, count, { step = 2.5, minLoad = 20 } = {}) {
  const work = Number(workLoad);
  const n = Math.min(5, Math.max(0, Math.round(Number(count) || 0)));
  if (!n || !Number.isFinite(work) || work <= 0) return [];
  const out = [];
  for (const [pct, reps] of LADDERS[n]) {
    let load = round(work * pct, step);
    if (work > minLoad) load = Math.max(minLoad, load);
    if (load >= work) continue;
    if (out.length && load <= out.at(-1).load) continue; // niente serie doppie su carichi piccoli
    out.push({ load, reps, pct });
  }
  return out;
}

// Riscaldamento scritto a mano (Nave 20/12): non conta nelle statistiche e il coach non lo vede (righe senza done_at
// in workout_logs.warmups), ma l'atleta lo ritrova come proposta la volta dopo. Ogni riga porta il nome dell'esercizio,
// così si ritrova anche se la scheda cambia o se l'esercizio è in un allenamento bonus.
const nameKey = s => String(s || "").trim().toLowerCase();
const typed = r => r && (r.load != null || r.reps != null);

export function lastWarmup({ exercise, workouts = [], excludeWorkoutId = null }) {
  const sorted = workouts.filter(w => w && w.id !== excludeWorkoutId && w.warmups && typeof w.warmups === "object")
    .sort((a, b) => (b.performed_on || "").localeCompare(a.performed_on || "") || (b.started_at || "").localeCompare(a.started_at || ""));
  for (const w of sorted) {
    const own = w.warmups[exercise.id];
    const rows = Array.isArray(own) && own.some(typed) ? own
      : Object.values(w.warmups).find(r => Array.isArray(r) && r.some(x => typed(x) && nameKey(x.name) === nameKey(exercise.name)));
    if (rows?.some(typed)) return rows.map(r => ({ load: r?.load ?? null, reps: r?.reps ?? null }));
  }
  return [];
}

// Righe del riscaldamento da mostrare: almeno quelle chieste dal coach, più quelle aggiunte oggi o l'ultima volta.
// La proposta (segnaposto) è quella scritta l'ultima volta, altrimenti il calcolo dal carico allenante.
export function warmupPlan({ count = 0, workLoad = null, saved, memory = [] }) {
  const ramp = warmupSets(workLoad, count);
  const min = Math.min(5, Math.max(0, Number(count) || 0));
  // Toccato oggi (anche solo una riga tolta): decidono le righe di oggi; altrimenti anche quelle in più dell'ultima volta.
  const n = Array.isArray(saved) ? Math.max(min, saved.length) : Math.max(min, memory.length);
  return Array.from({ length: n }, (_, k) => {
    const mine = saved?.[k] || {};
    const sug = typed(memory[k]) ? memory[k] : ramp[k] || {};
    return { k, load: mine.load ?? null, reps: mine.reps ?? null, loadText: mine.loadText, suggestLoad: sug.load ?? null, suggestReps: sug.reps ?? null, fromMemory: typed(memory[k]) };
  });
}
