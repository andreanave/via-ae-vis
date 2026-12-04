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
