// Righe di dettaglio "Carico fisso · 3 × 7-10 · RIR 1-1-1": se vanno a capo, devono farlo solo
// tra un pezzo e l'altro, mai dentro "3 × 7-10" o "Check-in" (Nave, 10/12). Dentro ogni pezzo
// corto gli spazi diventano non separabili e il trattino non spezzabile; i pezzi lunghi
// (note libere) restano come sono, così possono andare a capo normalmente.
const NBSP = " ";
const NBHY = "‑";
// Separatori dove si può andare a capo: " · " e " + " (più righe di serie).
const SEP = /( · | \+ )/;
export function keepTogether(text) {
  if (text == null) return text;
  return String(text).split(SEP).map(p => (SEP.test(p) || p.length > 28 ? p : p.replace(/ /g, NBSP).replace(/-/g, NBHY))).join("");
}
