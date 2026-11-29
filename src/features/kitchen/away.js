// Pasti fuori casa di un giorno: preferenza solo locale (serve ai promemoria della sera, non al coach).
export const awayKey = day => `via-ae-vis:fuori:${day}`;
export const readAway = day => {
  try { return new Set(JSON.parse(localStorage.getItem(awayKey(day)) || "[]")); } catch { return new Set(); }
};
export const writeAway = (day, set) => {
  try { localStorage.setItem(awayKey(day), JSON.stringify([...set])); } catch { /* storage non disponibile */ }
};
