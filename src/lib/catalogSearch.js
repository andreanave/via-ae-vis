// Ricerca nel catalogo alimenti sul telefono (Nave 10/12): stessa regola del database (search_foods),
// così funziona anche offline e risponde a ogni tasto senza aspettare la rete.

// Come public.food_norm: minuscolo, accenti italiani tolti, apostrofi in spazi.
const FROM = "àáâäèéêëìíîïòóôöùúûüÀÁÂÄÈÉÊËÌÍÎÏÒÓÔÖÙÚÛÜ'’";
const TO = "aaaaeeeeiiiioooouuuuaaaaeeeeiiiioooouuuu  ";
const MAP = new Map([...FROM].map((c, i) => [c, TO[i]]));
export const foodNorm = t => [...String(t ?? "")].map(c => (MAP.has(c) ? MAP.get(c) : c)).join("").toLowerCase();

export const queryWords = q => foodNorm(q).split(" ").filter(Boolean);

const byName = (a, b) => a.name.length - b.name.length || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

// «mela» deve dare prima la mela, poi melanzane e melagrane.
const wholeStart = (t, phrase) => t.startsWith(phrase) && !/[a-z0-9]/.test(t[phrase.length] || "");

// Come search_foods, con in più la parola intera davanti a tutto (Nave to-do 21/12): tutte le parole devono comparire; prima chi comincia con la frase,
// poi le voci verificate, poi CREA prima di Ciqual, poi i nomi più corti.
export function searchExact(foods, q, maxRows = 20) {
  const words = queryWords(q);
  if (!words.length) return [];
  const phrase = words.join(" ");
  const hits = [];
  for (const f of foods) {
    if (f.merged_into) continue;
    const t = f.search_text || "";
    if (words.every(w => t.includes(w))) hits.push(f);
  }
  hits.sort((a, b) =>
    (wholeStart(b.search_text, phrase) - wholeStart(a.search_text, phrase))
    || (b.search_text.startsWith(phrase) - a.search_text.startsWith(phrase))
    || ((b.status === "verified") - (a.status === "verified"))
    || ((a.source === "ciqual") - (b.source === "ciqual"))
    || byName(a, b));
  return hits.slice(0, Math.min(Math.max(maxRows, 1), 100));
}

// Radice grezza per singolare/plurale e maschile/femminile: "mele" trova "mela", "uova" trova "uovo".
const stem = w => (w.length >= 4 && /[aeiou]$/.test(w) ? w.slice(0, -1) : w);
const wordStart = (t, w) => t.startsWith(w) || t.includes(` ${w}`);

/**
 * Ricerca comoda per chi scrive al volo: tollera singolare/plurale, premia l'inizio delle parole,
 * gli alimenti che l'atleta usa già (prefer: Map id → peso) e il codice a barre esatto.
 */
export function searchSmart(foods, q, { maxRows = 30, prefer = new Map() } = {}) {
  const words = queryWords(q);
  if (!words.length) return [];
  const phrase = words.join(" ");
  const code = /^(\d{8,14}|a\d{9})$/i.test(phrase) ? phrase.toUpperCase() : null; // anche il codice farmaceutico «A» + 9 cifre
  const stems = words.map(stem);
  const scored = [];
  for (const f of foods) {
    if (f.merged_into) continue;
    const t = f.search_text || "";
    if (code && String(f.barcode || "").toUpperCase() === code) { scored.push([f, 1e6]); continue; }
    let s = 0;
    let ok = true;
    for (let i = 0; i < words.length; i++) {
      if (t.includes(words[i])) s += wordStart(t, words[i]) ? 30 : 12;
      else if (t.includes(stems[i])) s += wordStart(t, stems[i]) ? 20 : 6;
      else { ok = false; break; }
    }
    if (!ok) continue;
    const name = foodNorm(f.name);
    if (wholeStart(name, phrase)) s += 40;
    else if (name.startsWith(phrase)) s += words.length === 1 ? 22 : 40;
    else if (t.startsWith(phrase)) s += 25;
    if (wordStart(name, words[0]) || wordStart(name, stems[0])) s += 15;
    if (f.status === "verified") s += 8;
    if (f.source === "crea") s += 4;
    else if (f.source === "ciqual") s -= 3;
    if (f.kcal === null || f.kcal === undefined) s -= 25;
    s += prefer.get(f.id) || 0;
    s -= Math.min(f.name.length, 60) / 6;
    scored.push([f, s]);
  }
  scored.sort((a, b) => b[1] - a[1] || byName(a[0], b[0]));
  return scored.slice(0, maxRows).map(([f]) => f);
}
