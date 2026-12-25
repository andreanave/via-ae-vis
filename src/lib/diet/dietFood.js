// Un alimento scritto come capita: «80 g di pasta», «Pasta: 80g a crudo», «2 uova», «1 cucchiaio d'olio», «insalata q.b.».
// Restituisce sempre il testo di partenza (raw) e, quando qualcosa non è chiaro, un dubbio { why, seen } da confermare.
// Vale la stessa regola del lettore Fiber: non si inventa nulla, quello che non si legge resta vuoto.

// Unità come le usa il resto dell'app (src/lib/fiber/quantity.js), più quelle delle diete scritte a mano.
const UNITS = [
  ["g", "g|gr|grammi|grammo"], ["kg", "kg|chili|chilo"], ["ml", "ml"], ["cl", "cl"], ["l", "l|lt|litri|litro"],
  ["porzione", "porzion[ei]"], ["capsula", "capsul[ae]|cps"], ["compressa", "compress[ae]|cpr"], ["misurino", "misurin[io]|scoop"],
  ["cucchiaino", "cucchiain[io]"], ["cucchiaio", "cucchia[io]|cucchiaio"], ["fetta", "fett[ae]|fettin[ae]"], ["pezzo", "pz|pezz[io]"],
  ["vasetto", "vasett[io]"], ["bicchiere", "bicchier[ei]"], ["tazza", "tazz[ae]"], ["tazzina", "tazzin[ae]"],
  ["scatoletta", "scatolett[ae]"], ["bustina", "bustin[ae]"], ["manciata", "manciat[ae]"], ["pizzico", "pizzic(?:o|hi)"], ["quadretto", "quadrett[io]"],
];
export const UNIT_CHOICES = ["g", "ml", "pezzo", "fetta", "cucchiaio", "cucchiaino", "porzione", "misurino", "vasetto", "bicchiere", "tazza", "scatoletta", "manciata"];
const FACTOR = { kg: ["g", 1000], cl: ["ml", 10], l: ["ml", 1000] };
const UNIT = `(?:${UNITS.map(u => u[1]).join("|")})`;
const NUMBER = "(?:\\d\\s*/\\s*\\d(?!\\d)|\\d+(?:[.,]\\d+)?\\s*[½¼¾]?|[½¼¾])";
const QTY = `(${NUMBER})(?:\\s*(?:-|–|/|÷|a)\\s*(\\d+(?:[.,]\\d+)?))?`;
const END = "(?![\\p{L}\\d])";
const WITH_UNIT = new RegExp(`(?<![\\p{L}\\d.,/])(?:circa\\s+|ca\\.?\\s+|~\\s*)?${QTY}\\s*(${UNIT})\\.?${END}`, "iu");
const UNIT_FIRST = new RegExp(`(?<![\\p{L}])(g|gr|ml)\\.?\\s*(\\d+(?:[.,]\\d+)?)${END}`, "iu"); // «pasta gr. 80»
const COUNT = new RegExp(`^${QTY}\\s+(?=\\p{L})`, "iu"); // «2 uova»
const COUNT_LAST = /^(.*?\p{L})\s*:?\s*(?:[x×]\s*|n\.?\s*)?(\d{1,2})$/iu; // «uova 2», «noci x3»
const WORDS = [[/^(?:un|uno|una)\s+/i, 1], [/^un['’]\s*/i, 1], [/^mezz[oa]\s+/i, 0.5], [/^due\s+/i, 2], [/^tre\s+/i, 3], [/^quattro\s+/i, 4]];
const FREE = /\(?\b(?:q\.?\s?b\.?|quanto basta|a piacere|a volont[àa]|liber[aoie](?: quantit[àa])?|senza limiti|ad libitum)(?![\p{L}])\)?/iu;
const FREQUENCY = /[,;(]?\s*\b(?:max(?:imo)?|al massimo|non pi[ùu] di)\s*(\d|una|due|tre|quattro)\s*(?:volt[ae]|x)\s*(?:\/|a(?:lla)?|per)?\s*(?:settimana|sett\.?)\)?/i;
const NUM_WORD = { una: 1, due: 2, tre: 3, quattro: 4 };

export const toNumber = s => {
  const t = String(s ?? "").replace(/\s+/g, "").replace(",", ".");
  const half = { "½": 0.5, "¼": 0.25, "¾": 0.75 };
  const sign = t.slice(-1);
  if (half[sign]) return (Number(t.slice(0, -1)) || 0) + half[sign];
  const f = t.match(/^(\d+)\/(\d+)$/);
  if (f) return Number(f[2]) ? Number(f[1]) / Number(f[2]) : null;
  return t && Number.isFinite(Number(t)) ? Number(t) : null;
};
export const unitOf = word => {
  const w = String(word || "").toLowerCase().replace(/\.$/, "");
  return UNITS.find(([, re]) => new RegExp(`^(?:${re})$`, "i").test(w))?.[0] || null;
};
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
const strip = s => s.replace(/^[\s\-–—•*·▪◦●○►>✓☐+]+/, "").replace(/^\d{1,2}[.)]\s+(?=\p{L})/u, "").trim();
const tidyName = s => cap(s.replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/^[\s:;,.\-–=(|]+|[\s:;,\-–=(|]+$/g, "").replace(/^(?:di|del|della|dello|dei|degli|delle)\s+|^(?:d|dell)['’]\s*/i, "").trim());

// Quantità che stonano: un refuso o una cifra letta male. Non si corregge, si chiede.
const LIGHT = /\b(olio|burro|noci|mandorle|nocciole|anacardi|pistacchi|semi|miele|marmellata|cioccolat|parmigiano|grana|whey|proteine in polvere)/i;
const HEAVY = /\b(acqua|latte|verdur|insalat|zucchin|patat|anguria|melone|minestr|passato|zupp|brodo|t[èe]|tisana)/i;
const TINY = /\b(sale|spezi|curcuma|cannella|lievito|creatina|zenzero|pepe|dolcificante|stevia|aroma)/i;
export function oddQuantity({ name = "", qty, unit }) {
  if (qty === null || qty === undefined) return "";
  if (unit === "g" || unit === "ml") {
    if (qty > (LIGHT.test(name) ? 80 : HEAVY.test(name) ? 3000 : 500)) return "La quantità sembra alta.";
    if (qty < 5 && !TINY.test(name)) return "La quantità sembra bassa.";
  } else if (qty > 12) return "Il numero sembra alto.";
  return "";
}
export const food = ({ name, qty = null, unit = null, raw = "", why = "", free = false, note = "", max = null }) => {
  const f = FACTOR[unit];
  const c = { name, qty: qty === null ? null : Math.round(qty * (f?.[1] || 1) * 100) / 100, unit: f?.[0] || unit, raw: raw || name };
  if (free) c.free = true;
  const reason = why || (free ? "" : c.qty === null ? "Manca la quantità." : oddQuantity(c));
  if (reason) c.doubt = { why: reason, seen: c.raw };
  return { c, note, max };
};

/** Testo di un solo alimento → { c: componente del piano, note, max: volte a settimana } oppure null se non c'è un nome. */
export function parseFood(text) {
  const raw = strip(String(text || "").replace(/\s+/g, " "));
  // «Primo: pasta 70 g»: l'etichetta non fa parte del nome.
  let t = raw.replace(/^(?:primo|secondo|contorno|fonte (?:di )?\p{L}+|proteine|carboidrati|grassi|condimento|dessert)\s*:\s*(?=.*\p{L}{3})/iu, ""), max = null;
  const freq = t.match(FREQUENCY);
  if (freq) { max = Number(freq[1]) || NUM_WORD[freq[1].toLowerCase()] || null; t = t.replace(FREQUENCY, " ").trim(); }
  const make = (name, rest) => {
    const n = tidyName(name).replace(/^\d+\s+(?=\p{L}{3})/u, x => (rest.why ||= "Nella riga c'è più di una quantità: controlla.", x && "")).replace(/^./u, x => x.toUpperCase());
    if (!/\p{L}{2}/u.test(n)) return null;
    // Un altro numero nel nome o nella nota vuol dire che la riga conteneva due cose: mai lasciarlo passare in silenzio.
    const twice = /\d(?![\d.,]*\s*%)/.test(n) || WITH_UNIT.test(rest.note || "") || FREE.test(rest.note || "");
    const list = /\p{L},\s+\p{L}{4}/u.test(n) && !rest.free; // «100 g di tonno, verdura»
    return { ...food({ name: n, raw, ...rest, why: rest.why || (twice ? "Nella riga c'è più di una quantità: controlla." : list ? "Forse sono due alimenti: il secondo si aggiunge poi dal piano." : "") }), max };
  };
  const range = (a, b) => (b && toNumber(b) !== toNumber(a) ? { why: `C'è un intervallo (${a.trim()}-${b.trim()}): scegli la quantità.` } : {});

  let m = t.match(WITH_UNIT), qty, unit, more = {};
  if (m) { qty = toNumber(m[1]); unit = unitOf(m[3]); more = range(m[1], m[2]); }
  else if ((m = t.match(UNIT_FIRST))) { qty = toNumber(m[2]); unit = unitOf(m[1]); }
  if (m) {
    const before = t.slice(0, m.index), after = t.slice(m.index + m[0].length);
    if (tidyName(before)) {
      // «Pasta 80 g a crudo»: quello che segue è una precisazione, non un altro alimento.
      const note = after.replace(/^[\s,;:.)\-–]+|[\s(]+$/g, "").trim();
      const openName = before.replace(/\s*[(\[]\s*$/, "");
      return make(openName, { qty, unit, note: note.replace(/^\((.*)\)$/, "$1"), ...more });
    }
    const [, name, note] = after.match(/^(.*?)(?:\s*\(([^)]*)\)\s*)?$/) || [null, after, ""];
    return make(name, { qty, unit, note: note || "", ...more });
  }
  if (FREE.test(t)) return make(t.replace(FREE, " "), { free: true });
  for (const [re, n] of WORDS) if (re.test(t)) {
    const rest = t.replace(re, "");
    const u = rest.match(new RegExp(`^(${UNIT})\\.?${END}\\s*(.*)$`, "iu"));
    return u ? make(u[2], { qty: n, unit: unitOf(u[1]) }) : make(rest, { qty: n, unit: "pezzo" });
  }
  if ((m = t.match(COUNT))) {
    const n = toNumber(m[1]);
    // «80 pasta»: un numero grande senza unità sono quasi certamente grammi, ma lo decide chi carica.
    return make(t.slice(m[0].length), n > 12 ? { qty: n, unit: "g", why: "Non c'è l'unità: sono grammi?" } : { qty: n, unit: "pezzo", ...range(m[1], m[2]) });
  }
  if ((m = t.match(COUNT_LAST))) return make(m[1], { qty: Number(m[2]), unit: Number(m[2]) > 12 ? "g" : "pezzo", why: Number(m[2]) > 12 ? "Non c'è l'unità: sono grammi?" : "" });
  if ((m = t.match(/^(.*?\p{L})\s*[:\-–]?\s*(\d{3})$/u))) return make(m[1], { qty: Number(m[2]), unit: "g", why: "Non c'è l'unità: sono grammi?" });
  return make(t, {});
}
export const hasQuantity = t => WITH_UNIT.test(t) || UNIT_FIRST.test(t) || COUNT.test(strip(t)) || FREE.test(t) || WORDS.some(([re]) => re.test(strip(t)));

// Alternative e alimenti insieme nella stessa riga: [[componenti opzione 1], [opzione 2], ...], uno per gruppo.
const OR = /\s*(?:,\s*)?\b(?:oppure|in alternativa(?:\s+a[li]?)?|o in alternativa)\b\s*:?\s*/i;
const NEXT_QTY = `(?=(?:\\d|½|¼|un[oa']?\\s|mezz[oa]\\s))`;
const AND = new RegExp(`\\s*\\+\\s*|\\s*;\\s*|\\s+(?:e|con)\\s+${NEXT_QTY}|,\\s+${NEXT_QTY}`, "i");
const splitAnd = t => t.split(AND).flatMap(p => {
  // «Riso 100, pollo 180 g, insalata»: la virgola divide quando almeno due parti hanno una quantità.
  const parts = p.split(/,\s+(?![^(]*\))/);
  return parts.filter(x => hasQuantity(x) || /\p{L}\s+\d{2,3}$/u.test(x.trim())).length > 1 ? parts : [p];
}).map(s => s.trim()).filter(Boolean);

/** Riga → { groups: [{ options: [{ foods: [{c, note, max}] }] }] }. Le parti senza quantità la prendono da quella vicina. */
export function parseFoodLine(text) {
  const t = strip(String(text || "").replace(/\s+/g, " "));
  let options = t.split(OR).filter(Boolean);
  let guessed = false;
  if (options.length === 1) {
    // «Pasta o riso 80 g», «Pollo / tacchino 150 g»: si divide, ma si chiede conferma.
    const parts = t.split(/\s+o\s+|\s+\/\s+/i).map(s => s.trim()).filter(Boolean);
    if (parts.length > 1 && parts.length <= 6 && hasQuantity(t) && !AND.test(t)) { guessed = !parts.every(hasQuantity); options = parts; }
  }
  const read = options.map(o => splitAnd(o).map(parseFood).filter(Boolean)).filter(o => o.length);
  if (!read.length) return { groups: [] };
  if (read.length === 1) return { groups: read[0].map(f => ({ options: [{ foods: [f] }] })) };
  const known = read.flat().filter(f => f.c.qty !== null);
  if (known.length === 1 && read.every(o => o.length === 1)) {
    for (const o of read) if (o[0].c.qty === null && !o[0].c.free) {
      const { qty, unit } = known[0].c;
      o[0] = { ...o[0], c: { ...o[0].c, qty, unit, doubt: { why: guessed ? "È un'alternativa con la stessa quantità?" : "Vale la stessa quantità dell'altro?", seen: t } } };
    }
  }
  return { groups: [{ options: read.map(foods => ({ foods })) }] };
}
