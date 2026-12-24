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

// Parole che non dicono niente: «latte di mandorla» deve trovare «Latte, mandorla».
const STOP = new Set(["di", "del", "della", "dello", "dei", "degli", "delle", "d", "al", "allo", "alla", "ai", "agli", "alle", "all", "con", "e", "ed", "il", "lo", "la", "i", "gli", "le", "l",
  "un", "una", "uno", "in", "da", "per", "a"]); // «senza» conta: senza lattosio, senza zucchero
const useful = words => { const w = words.filter(x => !STOP.has(x)); return w.length ? w : words; };
// Nomi diversi dello stesso alimento.
const SYNONYMS = [["anguria", "cocomero"], ["cachi", "kaki", "loti"], ["arachidi", "noccioline"], ["melagrana", "melograno"], ["papaya", "papaia"], ["yogurt", "yoghurt", "iogurt"],
  ["mais", "granturco"], ["fagiolini", "cornetti"], ["prugne", "susine"], ["couscous", "cuscus", "cous"], ["hamburger", "burger"],
  ["bietola", "bieta", "coste"], ["pompelmo", "grapefruit"], ["zenzero", "ginger"], ["curcuma", "turmeric"], ["anacardi", "cashew"], ["tacchino", "turkey"]];
const synonymsOf = w => SYNONYMS.filter(g => g.some(x => stem(x) === stem(w))).flat().filter(x => stem(x) !== stem(w));

// Distanza tra due parole contando come uno anche lo scambio di lettere vicine; oltre max si smette.
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], prev2[j - 2] + 1);
    }
    if (Math.min(...row) > max) return max + 1;
    prev2 = prev; prev = row;
  }
  return prev[b.length];
}
// Parole usate negli elenchi e quante volte: si calcolano una volta per elenco.
const vocabularies = new WeakMap();
const vocabulary = foods => {
  let v = vocabularies.get(foods);
  if (!v) {
    v = new Map();
    for (const f of foods) for (const w of (f.search_text || "").split(/[^a-z]+/)) if (w.length >= 4) v.set(w, (v.get(w) || 0) + 1);
    vocabularies.set(foods, v);
  }
  return v;
};
// Errore di battitura: la ricerca riscritta con le parole più vicine che esistono, o null se non c'è niente da correggere.
export function correctQuery(lists, q) {
  const words = queryWords(q);
  if (!words.length || words.some(w => /\d/.test(w))) return null;
  const vocs = lists.map(vocabulary);
  let changed = false;
  const out = words.map(w => {
    const s = stem(w);
    if (STOP.has(w) || w.length < 4 || lists.some(l => l.some(f => (f.search_text || "").includes(s)))) return w;
    const max = w.length >= 7 ? 2 : 1;
    let best = null;
    for (const voc of vocs) for (const [x, n] of voc) {
      const d = editDistance(w, x, max);
      if (d <= max && (!best || d < best.d || (d === best.d && n > best.n))) best = { x, d, n };
    }
    if (best) changed = true;
    return best ? best.x : w;
  });
  return changed ? out.join(" ") : null;
}

const digits = c => String(c || "").toUpperCase().replace(/^0+/, ""); // UPC a 12 cifre = EAN a 13 con lo zero davanti

/**
 * Ricerca comoda per chi scrive al volo: tollera singolare/plurale, premia l'inizio delle parole,
 * gli alimenti che l'atleta usa già (prefer: Map id → peso) e il codice a barre esatto. Salta «di», «con»… e conosce i sinonimi.
 * bonus: punti in più per voce (es. i prodotti più letti).
 */
export function searchSmart(foods, q, { maxRows = 30, prefer = new Map(), bonus = null } = {}) {
  const typed = queryWords(q);
  if (!typed.length) return [];
  const phrase = typed.join(" ");
  const words = useful(typed);
  const code = /^(\d{8,14}|a\d{9})$/i.test(phrase) ? phrase.toUpperCase() : null; // anche il codice farmaceutico «A» + 9 cifre
  const stems = words.map(stem);
  const others = words.map(synonymsOf);
  const scored = [];
  for (const f of foods) {
    if (f.merged_into) continue;
    const t = f.search_text || "";
    if (code && f.barcode && digits(f.barcode) === digits(code)) { scored.push([f, 1e6]); continue; }
    let s = 0;
    let ok = true;
    for (let i = 0; i < words.length; i++) {
      if (t.includes(words[i])) s += wordStart(t, words[i]) ? 30 : 12;
      else if (t.includes(stems[i])) s += wordStart(t, stems[i]) ? 20 : 6;
      else if (others[i].some(o => wordStart(t, stem(o)))) s += 18;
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
    if (bonus) s += bonus(f);
    s -= Math.min(f.name.length, 60) / 6;
    scored.push([f, s]);
  }
  scored.sort((a, b) => b[1] - a[1] || byName(a[0], b[0]));
  return scored.slice(0, maxRows).map(([f]) => f);
}
