// Frutta e verdura di stagione in Italia e porzioni di frutta (dati in produceData.js).
// Porzioni: comanda sempre la tabella del nutrizionista; per un frutto che non c'è l'app stima i grammi
// con gli stessi carboidrati di una porzione della tabella, e lo dice (Nave 23/12).
import { FRUITS, VEGETABLES } from "./produceData.js";

const plain = s => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const listOf = kind => (kind === "veg" ? VEGETABLES : FRUITS);
const index = list => { const m = new Map(); for (const p of list) for (const n of [p.name, ...p.alt]) m.set(plain(n), p); return m; };
const INDEX = { fruit: index(FRUITS), veg: index(VEGETABLES) };

// La voce dell'elenco per un nome scritto in qualsiasi modo: «Uva bianca», «Mela golden (con buccia)», «Fichi d'India».
// Si accorcia dal fondo, così «mela cotogna» trova le cotogne prima della mela.
export const findProduce = (kind, name) => {
  const words = plain(name).split(" ").filter(Boolean);
  for (let n = words.length; n > 0; n--) { const hit = INDEX[kind].get(words.slice(0, n).join(" ")); if (hit) return hit; }
  return null;
};
// Stesso frutto (o verdura) scritto in modi diversi. Fuori elenco decide la radice della prima parola.
const stem = s => plain(s).split(" ")[0].replace(/(he|hi|ia|ie|e|i|a|o)$/, "");
export const sameProduce = (a, b, kind = "fruit") => {
  const x = findProduce(kind, a), y = findProduce(kind, b);
  if (x || y) return x === y;
  return stem(a).length > 1 && stem(a) === stem(b);
};

// ── Mesi ────────────────────────────────────────────────────────────────────
export const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
export const monthOf = (date = new Date()) => date.getMonth() + 1;
export const toMonth = m => `${/^[ao]/.test(MONTHS[m - 1]) ? "ad" : "a"} ${MONTHS[m - 1]}`; // «ad aprile», «a marzo»
const next = m => (m % 12) + 1;
const always = p => p.months.length === 0;
// true di stagione, false no; null se non è in elenco (non si sa).
export const inSeason = (kind, name, month = monthOf()) => { const p = findProduce(kind, name); return p ? always(p) || p.months.includes(month) : null; };
export const allYear = (kind, name) => { const p = findProduce(kind, name); return Boolean(p) && always(p); };

// Di stagione in un mese, in quest'ordine: prima chi è proprio del periodo, in fondo chi c'è tutto l'anno.
export const seasonal = (kind, month = monthOf()) => {
  const list = listOf(kind).filter(p => !p.noPortion);
  return [...list.filter(p => p.months.includes(month)), ...list.filter(always)].map(p => p.name);
};
export const freshNow = (kind, month = monthOf()) => listOf(kind).filter(p => !p.noPortion && p.months.includes(month));
export const arriving = (kind, month = monthOf()) => listOf(kind).filter(p => !p.noPortion && !p.months.includes(month) && p.months.includes(next(month)));
export const allProduce = kind => listOf(kind).map(p => p.name).sort((a, b) => a.localeCompare(b, "it"));

// «fino a marzo», «fino ad aprile», «ultimo mese», «da maggio», «tutto l'anno».
export const seasonLabel = (kind, name, month = monthOf()) => {
  const p = typeof name === "string" ? findProduce(kind, name) : name;
  if (!p) return "";
  if (always(p)) return "tutto l'anno";
  const last = p.months.at(-1);
  if (!p.months.includes(month)) return `da ${MONTHS[p.months[0] - 1]} ${toMonth(last)}`;
  return last === month ? "ultimo mese" : `fino ${toMonth(last)}`;
};

// Cerca per nome, anche per gli altri nomi («cocomero» trova Anguria).
export const searchProduce = (kind, query, extra = []) => {
  const q = plain(query);
  if (!q) return [];
  const hit = listOf(kind).filter(p => [p.name, ...p.alt].some(n => ` ${plain(n)}`.includes(` ${q}`))).map(p => p.name);
  return [...extra.filter(n => ` ${plain(n)}`.includes(` ${q}`)), ...hit.filter(n => !extra.some(e => sameProduce(e, n, kind)))];
};

// ── Porzioni di frutta ──────────────────────────────────────────────────────
export const STANDARD_FRUIT = 150; // porzione standard di frutta fresca, quando non c'è altro
const inGrams = e => e.unit === "g" && Number(e.qty) > 0;
export const tableEntry = (table, name) => (table?.entries || []).find(e => sameProduce(e.name, name)) || null;
// Grammi di una porzione dalla tabella del nutrizionista (se c'è), altrimenti null.
export const portionGrams = (table, name) => { const e = tableEntry(table, name); return e && inGrams(e) ? Number(e.qty) : null; };

// Carboidrati di una porzione «tipo» della tabella: il valore di mezzo, così un frutto fuori scala non sposta la stima.
export const tableCarbs = table => {
  const v = (table?.entries || []).filter(e => inGrams(e) && !e.approved).map(e => ((findProduce("fruit", e.name)?.carbs || 0) * Number(e.qty)) / 100)
    .filter(n => n > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};
// Stima per un frutto fuori dalla tabella, a multipli di 10 g. null se non si può stimare come porzione di frutta.
export const estimateGrams = (table, name) => {
  const p = findProduce("fruit", name);
  if (p?.noPortion) return null;
  const target = tableCarbs(table);
  if (!target || !p?.carbs) return STANDARD_FRUIT;
  return Math.min(400, Math.max(80, Math.round((target / p.carbs) * 10) * 10));
};
export const noPortionReason = name => findProduce("fruit", name)?.noPortion || null;
// Fuori dalla frutta consigliata: la tabella c'è e questo frutto non c'è. Senza tabella non esiste un elenco da rispettare.
export const offList = (table, name) => Boolean(table?.entries?.length) && !tableEntry(table, name);

// Tabella del piano più i frutti che il coach ha aggiunto dopo (per tutti o per questo atleta). I grammi del piano vincono.
export const withExtraFruits = (table, extras = []) => {
  if (!table) return table;
  const add = [];
  for (const x of extras) {
    if (!x?.name || !(Number(x.grams) > 0) || tableEntry(table, x.name) || add.some(e => sameProduce(e.name, x.name))) continue;
    add.push({ name: x.name, qty: Number(x.grams), unit: "g", approved: true });
  }
  return add.length ? { ...table, entries: [...table.entries, ...add] } : table;
};

// Porzione composta da più frutti: ognuno pesa la sua porzione divisa per quanti frutti sono (regola del nutrizionista).
// portions = quante porzioni prevede il pasto; planned = grammi scritti nel piano per quel pasto (es. 200 g).
// Ordine: tabella, poi grammi del piano (revisione 6/12: 200 g divisi in due erano 75 + 75), poi la stima, segnata come tale.
export const splitPortion = (names, table, portions = 1, planned = null) => {
  const fromPlan = Number(planned) > 0 ? Number(planned) / (portions || 1) : null;
  const parts = names.map(name => {
    const inTable = portionGrams(table, name);
    const guess = inTable === null && fromPlan === null;
    const per = inTable ?? fromPlan ?? estimateGrams(table, name);
    return { name, grams: per === null ? null : Math.round(((per * portions) / names.length) / 5) * 5, fromTable: inTable !== null,
      ...(guess ? { estimate: true } : {}), ...(offList(table, name) ? { offList: true } : {}) };
  });
  // Tutti dai grammi del piano: il totale resta quello prescritto (200 g in tre = 65 + 65 + 70).
  if (fromPlan !== null && parts.length > 1 && parts.every(p => !p.fromTable)) {
    const total = Math.round(fromPlan * portions);
    parts[parts.length - 1].grams = total - parts.slice(0, -1).reduce((n, p) => n + p.grams, 0);
  }
  return parts;
};

// «Mela 150 g», e per una stima fuori elenco «Nespole 280 g (stima)»: il coach la riconosce anche nel diario.
export const produceText = list => list.map(f => [f.name, f.grams ? `${f.grams} g` : "", f.offList && f.estimate && f.grams ? "(stima)" : ""].filter(Boolean).join(" ")).join(", ");
