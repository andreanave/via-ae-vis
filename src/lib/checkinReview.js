// «Rivedi i check-in» (Nave 11/12): i check-in settimanali confermati, uno dopo l'altro, dal più vecchio.

// weeklies: [{ id, athlete_id, week_end, confirmed_at }], reviewed: Set di id già rivisti,
// athletes: [{ id, full_name, nickname }]. all = anche quelli già rivisti.
export function reviewQueue(weeklies, reviewed, athletes, all = false) {
  const byId = new Map((athletes || []).map(a => [a.id, a]));
  return (weeklies || [])
    .filter(w => byId.has(w.athlete_id) && (all || !reviewed.has(w.id)))
    .map(w => ({ ...w, athlete: byId.get(w.athlete_id), reviewed: reviewed.has(w.id) }))
    .sort((a, b) => String(a.confirmed_at || a.week_end).localeCompare(String(b.confirmed_at || b.week_end)));
}

export const queueLabel = (i, n) => (n ? `${Math.min(i + 1, n)} di ${n}` : "");
