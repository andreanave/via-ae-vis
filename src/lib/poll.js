// Sondaggi del coach nella community (Nave 11/12): conteggi, percentuali e il mio voto per ogni risposta.
// results: [{ option, votes }] dal database; mine: indici votati da me.
export function pollTally(options, results = [], mine = []) {
  const counts = (options || []).map((_, i) => results.filter(r => r.option === i).reduce((n, r) => n + (r.votes || 0), 0));
  const total = counts.reduce((a, b) => a + b, 0);
  const top = Math.max(0, ...counts);
  return {
    total,
    rows: (options || []).map((label, i) => ({
      i, label, votes: counts[i],
      pct: total ? Math.round((counts[i] / total) * 100) : 0,
      mine: mine.includes(i),
      lead: total > 0 && counts[i] === top,
    })),
  };
}

export const votesLabel = n => (n === 1 ? "1 voto" : `${n} voti`);

// Risposte da salvare: senza vuoti, senza doppioni, al massimo 6.
export function cleanOptions(list) {
  const seen = new Set();
  return (list || []).map(o => String(o || "").trim()).filter(o => {
    const k = o.toLowerCase();
    if (!o || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 6);
}
