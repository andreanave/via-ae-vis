// «Crema di frutta secca» scritta in un piano vuol dire una qualunque: di mandorle, nocciole, arachidi… (Nave 25/12:
// «intendendo un qualunque tipo, esempio burro di mandorla»). Burro e crema sono la stessa cosa.
import { foodNorm } from "./catalogSearch.js";

export const NUT_KINDS = [
  { key: "mandorle", label: "Mandorle", re: /mandorl|almond/ },
  { key: "nocciole", label: "Nocciole", re: /nocciol(?!in)|hazelnut/ },
  { key: "arachidi", label: "Arachidi", re: /arachid|noccioline|peanut/ },
  { key: "anacardi", label: "Anacardi", re: /anacard|cashew/ },
  { key: "pistacchi", label: "Pistacchi", re: /pistacch|pistachio/ },
];
const ANY = /frutta (secca|a guscio)/;
const CREAM = /\b(crem[ae]|burr[oi]|butter)\b/;
// Creme dolci, biscotti e prodotti proteici: hanno la frutta secca nel nome ma non sono di sola frutta secca.
const MIXED = /cacao|cioc|choco|cocoa|\blatte\b|\bmilk\b|wafer|macaron|biscott|barrett|cocco|coconut|protei|gelat|yogurt/;

export const nutQuery = kind => (kind ? `Crema di ${kind}` : "Crema di frutta secca");

// Che crema è scritta: { kind } con kind null = una qualunque. null se non è una crema di frutta secca.
export function nutCream(name) {
  const t = foodNorm(name);
  if (!CREAM.test(t) || MIXED.test(t)) return null;
  const kinds = NUT_KINDS.filter(k => k.re.test(t));
  if (kinds.length) return { kind: kinds[0].key, kinds: kinds.map(k => k.key) };
  return ANY.test(t) ? { kind: null, kinds: [] } : null;
}
export const anyNutCream = name => { const c = nutCream(name); return Boolean(c) && c.kind === null; };

// Un prodotto vero, con i valori di una crema di sola frutta secca: quelle zuccherate hanno molti più carboidrati.
export function pureNutCream(food) {
  const c = nutCream(food?.name);
  if (!c || !(Number(food.fat_g) >= 40) || food.carbs_g === null || food.carbs_g === undefined) return null;
  return Number(food.carbs_g) <= 25 ? c : null;
}

// Le creme di un tipo, o di tutti. Con «tutte» si alternano i tipi, così non si vedono solo quelle di arachidi.
export function nutCreamsIn(foods, kind = null, max = 12) {
  const groups = new Map(NUT_KINDS.map(k => [k.key, []]));
  for (const f of foods) {
    if (f.merged_into) continue;
    const c = pureNutCream(f);
    if (c && (!kind || c.kinds.includes(kind))) groups.get(kind || c.kind).push(f);
  }
  const lists = [...groups.values()], out = [];
  for (let i = 0; out.length < max && lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length && out.length < max) out.push(l[i]);
  return out;
}
