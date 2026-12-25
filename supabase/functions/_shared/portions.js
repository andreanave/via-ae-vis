// Quantità scritte a parole («due piatti», «una decina», «mezzo piatto») e peso di un pezzo o di una porzione servita.
// Nave 25/12: per il pranzo di Natale l'IA contava due piatti di agnolotti come uno e dieci grissini 30 g.
// Pesi indicativi di ciò che arriva in tavola (cotto e condito), non porzioni da dieta. Niente dipendenze:
// lo usano la edge function estimate-meal e la lettura del testo senza IA.

const WORDS = {
  un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, dodici: 12, quindici: 15, venti: 20,
  mezzo: 0.5, mezza: 0.5, paio: 2, decina: 10, dozzina: 12, ventina: 20,
};
// «una decina», «un paio di», «una mezza»: vale la seconda parola.
const COUNT = new RegExp(`^(?:circa |quasi )?(?:(?:un|una) (?=paio|decina|dozzina|ventina|mezz[ao]))?(\\d+(?:[.,]\\d+)?|${Object.keys(WORDS).sort((a, b) => b.length - a.length).join("|")})(?![a-zà-ù0-9/-])( e mezz[ao](?![a-zà-ù]))?`, "i");

// "due piatti" -> { count: 2, rest: "piatti" }; null se non comincia con un numero.
export function readCount(text) {
  const s = String(text || "").trim().replace(/^un'/i, "una ");
  const m = COUNT.exec(s);
  if (!m) return null;
  const count = (WORDS[m[1].toLowerCase()] ?? Number(m[1].replace(",", "."))) + (m[2] ? 0.5 : 0);
  return count > 0 && count <= 60 ? { count, rest: s.slice(m[0].length).trim() } : null;
}

const PLATE = /\b(piatt[oi]|porzion[ei]|scodell[ae]|ciotol[ae]|fondin[ae])\b/i;
const SLICE = /\bfett[ae]\b/i;
const GLASS = /\b(bicchier[ei]|calic[ei])\b/i;
// [alimento, unità (null = al pezzo), grammi di una unità, kcal per 100 g oltre cui il peso è a crudo e non si tocca]
const SERVED = [
  [/agnolott|raviol|tortell|cappellett|anolin|plin\b/i, PLATE, 250, 240],
  [/lasagn|cannellon|parmigiana di/i, PLATE, 300, 260],
  [/minestr|zupp[ae]|vellutat|passato di|\bbrodo\b/i, PLATE, 300, 200],
  [/\bpasta\b(?! frolla| sfoglia| di mandorl)|spaghett|\bpenne\b|tagliatell|fettuccin|rigaton|risott|gnocch|carbonara|amatriciana|polenta/i, PLATE, 280, 250],
  [/brasat|arrost|spezzatin|stracott|bollit|stufat|bistecc|tagliat|scaloppin|cotolett/i, PLATE, 160, 400],
  [/panetton|pandor|colomba/i, SLICE, 90, 600],
  [/tort[ae]|crostat/i, SLICE, 100, 600],
  [/\bpizz[ae]\b/i, null, 320, 400],
  [/\bvin[oi]\b|prosecco|spumante/i, GLASS, 125, 200],
  [/grissin/i, null, 7, 600],
];
const PART = /tranc|spicch|quart|pizzett|cucchia|morso|boccon|pacc|bust/i; // non è un pezzo intero: niente peso atteso

// Peso di una unità servita per quell'alimento, o null se non è fra quelli noti.
export function servedGrams(name, unitText, kcal = null) {
  const row = SERVED.find(([food, unit]) => food.test(name) && (unit ? unit.test(unitText) : !PLATE.test(unitText) && !SLICE.test(unitText) && !PART.test(unitText)));
  return row && !(kcal > row[3]) ? row[2] : null;
}

const WEIGHED = /(\d+(?:[.,]\d+)?)\s*(kg|gr|grammi|g|etti|etto|ml|cl|litri|litro|l)(?![a-zà-ù])/gi;
const TO_GRAMS = { kg: 1000, etti: 100, etto: 100, cl: 10, l: 1000, litri: 1000, litro: 1000 };
const weights = text => [...String(text || "").matchAll(WEIGHED)].map(m => Math.round(Number(m[1].replace(",", ".")) * (TO_GRAMS[m[2].toLowerCase()] || 1)));
const SMALL = /piccol|mini|assaggi|sottil|piattin|fettin|bambin|leggero/i;

// Alza i grammi quando l'IA non ha moltiplicato per quanti pezzi o piatti sono: sotto i tre quarti del peso atteso
// vale il peso atteso. Non abbassa mai, e non tocca ciò che è stato pesato o detto piccolo, né il peso a crudo.
// text: la descrizione dell'atleta; answers: le sue risposte alle domande («Fetta piccola» vale più del peso atteso).
export function countedGrams(item, { text = "", answers = "" } = {}) {
  const label = String(item.quantity_label || "");
  const read = readCount(label);
  if (!read || weights(label).length || SMALL.test(`${label} ${item.name} ${answers}`)) return item.grams;
  if (weights(text).some(w => w === item.grams || Math.round(w * read.count) === item.grams)) return item.grams; // pesato
  const cooked = !(item.state === "raw" && PLATE.test(read.rest));
  const unit = cooked ? servedGrams(item.name, read.rest, item.per100?.kcal) : null;
  const expected = unit ? Math.round(unit * read.count) : 0;
  return item.grams < expected * 0.75 ? expected : item.grams;
}
