// Frutta e verdura di stagione in Italia (calendario generale, indicativo), per i suggerimenti dei pasti.
// Prove iPhone 5/12 sera: stagione corrente al centro, si può passare alle altre e cercare.
export const SEASONS = [
  { key: "inverno", label: "Inverno", months: [12, 1, 2] },
  { key: "primavera", label: "Primavera", months: [3, 4, 5] },
  { key: "estate", label: "Estate", months: [6, 7, 8] },
  { key: "autunno", label: "Autunno", months: [9, 10, 11] },
];

const FRUIT = {
  inverno: ["Arancia", "Mandarino", "Clementina", "Kiwi", "Mela", "Pera", "Pompelmo", "Limone", "Cachi", "Melograno"],
  primavera: ["Fragole", "Nespole", "Ciliegie", "Kiwi", "Mela", "Pera", "Arancia", "Limone", "Albicocca"],
  estate: ["Pesca", "Albicocca", "Anguria", "Melone", "Fichi", "Prugne", "Ciliegie", "Mirtilli", "Lamponi", "More", "Uva", "Pera"],
  autunno: ["Uva", "Mela", "Pera", "Cachi", "Fichi", "Melograno", "Kiwi", "Castagne", "Mandarino", "Prugne"],
};
const VEG = {
  inverno: ["Broccoli", "Cavolfiore", "Cavolo nero", "Cavolini di Bruxelles", "Finocchi", "Carciofi", "Radicchio", "Spinaci", "Carote", "Porri", "Bietole"],
  primavera: ["Asparagi", "Carciofi", "Piselli", "Fave", "Spinaci", "Lattuga", "Rucola", "Ravanelli", "Agretti", "Carote", "Zucchine"],
  estate: ["Zucchine", "Pomodori", "Peperoni", "Melanzane", "Fagiolini", "Cetrioli", "Lattuga", "Rucola", "Basilico", "Carote"],
  autunno: ["Zucca", "Funghi", "Broccoli", "Cavolfiore", "Spinaci", "Bietole", "Radicchio", "Finocchi", "Cavolo verza", "Carote"],
};
// Sempre disponibili (importati o di serra): in fondo, in tutte le stagioni.
const ALWAYS_FRUIT = ["Banana", "Ananas", "Papaya", "Mango"];
const ALWAYS_VEG = ["Insalata mista", "Carote", "Pomodori"];

export const seasonOf = (date = new Date()) => SEASONS.find(s => s.months.includes(date.getMonth() + 1)).key;

export const seasonal = (kind, season) => {
  const base = (kind === "veg" ? VEG : FRUIT)[season] || [];
  const extra = kind === "veg" ? ALWAYS_VEG : ALWAYS_FRUIT;
  return [...base, ...extra.filter(x => !base.includes(x))];
};

export const allProduce = kind => {
  const table = kind === "veg" ? VEG : FRUIT;
  return [...new Set([...Object.values(table).flat(), ...(kind === "veg" ? ALWAYS_VEG : ALWAYS_FRUIT)])].sort((a, b) => a.localeCompare(b, "it"));
};

const norm = s => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/e$|i$|a$|o$/, "");

// Grammi di una porzione per un frutto, dalla tabella del nutrizionista (se c'è), altrimenti null.
export const portionGrams = (table, name) => {
  const e = (table?.entries || []).find(x => norm(x.name) === norm(name));
  return e && e.unit === "g" ? e.qty : null;
};

// Porzione composta da più frutti: ognuno pesa la sua porzione divisa per quanti frutti sono (regola del nutrizionista).
// portions = quante porzioni prevede il pasto; planned = grammi scritti nel piano per quel pasto (es. 200 g).
// Senza grammi in tabella valgono i grammi del piano (revisione 6/12: 200 g divisi in due erano 75 + 75),
// e solo se mancano anche quelli la porzione standard (150 g), segnata come stima.
export const STANDARD_FRUIT = 150;
export const splitPortion = (names, table, portions = 1, planned = null) => {
  const fromPlan = Number(planned) > 0 ? Number(planned) / (portions || 1) : null;
  const parts = names.map(name => {
    const inTable = portionGrams(table, name);
    const per = inTable ?? fromPlan ?? STANDARD_FRUIT;
    return { name, grams: Math.round(((per * portions) / names.length) / 5) * 5, fromTable: inTable !== null,
      ...(inTable === null && fromPlan === null ? { estimate: true } : {}) };
  });
  // Tutti dai grammi del piano: il totale resta quello prescritto (200 g in tre = 65 + 65 + 70).
  if (fromPlan !== null && parts.length > 1 && parts.every(p => !p.fromTable)) {
    const total = Math.round(fromPlan * portions);
    parts[parts.length - 1].grams = total - parts.slice(0, -1).reduce((n, p) => n + p.grams, 0);
  }
  return parts;
};

export const produceText = list => list.map(f => (f.grams ? `${f.name} ${f.grams} g` : f.name)).join(", ");

// Stesso frutto scritto in modi diversi ("Albicocche" e "Albicocca", "Fico" e "Fichi", "Uva bianca" e "Uva").
const stem = s => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim().split(/\s+/)[0].replace(/(he|hi|ia|ie|e|i|a|o)$/, "");
export const sameProduce = (a, b) => { const x = stem(a), y = stem(b); return x.length > 1 && x === y; };

// Le stagioni in cui un frutto o una verdura è di stagione; "sempre" per quelli che si trovano tutto l'anno.
export const seasonsOf = (kind, name) => {
  const table = kind === "veg" ? VEG : FRUIT;
  const always = (kind === "veg" ? ALWAYS_VEG : ALWAYS_FRUIT).some(x => sameProduce(x, name));
  const list = SEASONS.filter(s => table[s.key].some(x => sameProduce(x, name))).map(s => s.key);
  return always ? ["sempre", ...list] : list;
};
export const inSeason = (kind, name, season) => { const s = seasonsOf(kind, name); return s.includes("sempre") || s.includes(season); };
// "set – nov" e simili: mesi delle stagioni in cui è di stagione, per la riga del frutto.
const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
export const seasonLabel = (kind, name) => {
  const s = seasonsOf(kind, name);
  if (s.includes("sempre")) return "tutto l'anno";
  if (!s.length) return "";
  return s.map(k => SEASONS.find(x => x.key === k).label.toLowerCase()).join(", ");
};
export const monthsLabel = season => { const m = SEASONS.find(s => s.key === season)?.months || []; return m.length ? `${MONTHS[m[0] - 1]} – ${MONTHS[m.at(-1) - 1]}` : ""; };
