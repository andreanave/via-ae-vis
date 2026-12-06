// Lista della spesa dai pasti del piano dei prossimi giorni: alimenti sommati, divisi per reparto.
import { formatQty } from "../fiber/planDay.js";
import { chosenComponents, planDays } from "./planDays.js";
import { foodKey } from "./yields.js";

export const AISLES = [
  ["frutta-verdura", "Frutta e verdura"],
  ["carne", "Carne"],
  ["pesce", "Pesce"],
  ["latticini", "Latticini e uova"],
  ["salumi", "Salumi"],
  ["cereali", "Pane, pasta e cereali"],
  ["legumi", "Legumi"],
  ["dispensa", "Dispensa"],
  ["integratori", "Integratori"],
  ["altro", "Altro"],
];
export const AISLE_LABEL = Object.fromEntries(AISLES);

const RULES = [
  ["integratori", /omega|vitamina|magnesio|creatina|whey|proteine in polvere|integrat|capsul|multivitamin/],
  ["salumi", /bresaola|prosciutto|speck|fesa di tacchino affettat|salame|mortadella/],
  ["pesce", /pesce|merluzz|salmone|tonno|sgombro|orata|branzino|spigola|gamber|seppi|calamar|polpo|nasello|platessa|sogliola|trota|cernia|alici|sardin|baccala|vongol|cozze/],
  ["carne", /pollo|tacchino|manzo|vitello|bovino|maiale|lonza|macinat|hamburger|coniglio|agnello|bistecca|fesa|tagliata/],
  ["latticini", /yogurt|ricotta|latte|formagg|parmigiano|grana|mozzarella|fiocchi di latte|skyr|kefir|uov|albume|burro|stracchino|feta/],
  ["legumi", /lenticch|ceci|fagiol(?!ini)|piselli|edamame|fave|cicerchie|soia|tofu|tempeh/],
  ["cereali", /pasta|riso|farro|orzo|quinoa|cous|bulgur|pane|gallette|fette biscottate|crackers|avena|cereali|polenta|gnocchi|grano|miglio|piadina|tortill|farina|fiocchi/],
  ["dispensa", /olio|sale|miele|marmellata|cioccolat|noci|mandorle|nocciole|anacardi|pistacchi|semi|burro di|aceto|spezie|zucchero|cacao|caffe|te |tisana|olive|passata|pelati|dado|lievito/],
  ["frutta-verdura", /frutt|verdur|mela|pera|banana|arancia|kiwi|fragol|mirtill|ananas|pesca|albicocc|fichi|pompelmo|papaya|uva|melon|anguria|mandarin|clementin|limon|insalata|lattuga|rucola|spinac|zucchin|pomodor|broccol|carot|finocch|fagiolin|peperon|melanzan|patat|cipoll|aglio|funghi|cavol|zucca|asparag|cetriol|sedano|bietol|radicchio|avocado/],
];

export const aisleOf = name => {
  const k = foodKey(name);
  return RULES.find(([, re]) => re.test(k))?.[0] || "altro";
};

// Quantità da comprare leggibile: grammi arrotondati in su, kg sopra il chilo.
export function formatBuy(qty, unit, size = null) {
  if (unit === "g" || unit === "ml") {
    const rounded = qty >= 100 ? Math.ceil(qty / 10) * 10 : Math.ceil(qty);
    if (rounded >= 1000) {
      const big = (rounded / 1000).toLocaleString("it-IT", { maximumFractionDigits: 2 });
      return `${big} ${unit === "g" ? "kg" : "l"}`;
    }
    return `${rounded} ${unit}`;
  }
  return formatQty({ qty: Math.ceil(qty * 10) / 10, unit, size });
}

// Latticini e simili si comprano a vasetti/confezioni della porzione: "4 × 150 g" invece di "600 g"
// (prove iPhone 5/12 sera: lo yogurt greco è sempre 150 g a porzione). Vale quando ogni uso ha la stessa quantità.
const BY_PORTION = /yogurt|skyr|fiocchi di latte|kefir|ricotta|mozzarell|albume|budino|quark|hummus/;
export function buyText(e) {
  const base = formatBuy(e.qty, e.unit, e.size);
  const each = e.each && e.each.size === 1 ? [...e.each][0] : null;
  // Il singolo vasetto è esatto (125 g, non 130): si arrotonda solo il totale da comprare (revisione 6/12).
  if (each && e.uses > 1 && (e.unit === "g" || e.unit === "ml") && BY_PORTION.test(foodKey(e.name))) {
    return `${e.uses} × ${(Math.round(each * 10) / 10).toLocaleString("it-IT")} ${e.unit} (${base})`;
  }
  return base;
}

const itemId = (name, unit) => `${foodKey(name)}|${unit || ""}`;

/**
 * Voci della spesa per i giorni [start, start+days). skip: Set di nomi di pasto (minuscoli) da non contare
 * (es. pasti fuori casa). Ritorna [{ id, name, qty, unit, size, aisle, uses, text }], con uses = quante volte compare.
 */
export function buildShopping({ content, start, days, picks = new Map(), habits = new Map(), skip = new Set(), supplements = true, avoid = null }) {
  const byId = new Map();
  const add = (name, qty, unit, size = null, aisle = null) => {
    if (!name || !(Number(qty) > 0)) return;
    const id = itemId(name, `${unit}${size ? `:${size}` : ""}`);
    const e = byId.get(id) || { id, name, qty: 0, unit, size, aisle: aisle || aisleOf(name), uses: 0, each: new Set() };
    e.qty += Number(qty);
    e.uses += 1;
    e.each.add(Number(qty));
    byId.set(id, e);
  };
  for (const { meals, supplements: supps } of planDays(content, start, days)) {
    for (const meal of meals) {
      if (skip.has(meal.name.trim().toLowerCase())) continue;
      for (const group of meal.groups) {
        for (const c of chosenComponents(group, picks, habits, avoid).components) add(c.name, c.qty, c.unit, c.size || null);
      }
    }
    if (supplements) for (const s of supps) if (s.dose) add(s.name, s.dose.qty, s.dose.unit, null, "integratori");
  }
  const order = Object.fromEntries(AISLES.map(([k], i) => [k, i]));
  return [...byId.values()]
    .map(({ each, ...e }) => ({ ...e, text: buyText({ ...e, each }) }))
    .sort((a, b) => order[a.aisle] - order[b.aisle] || a.name.localeCompare(b.name, "it"));
}

// Aggiorna una lista salvata con le voci nuove, tenendo le spunte e le voci aggiunte a mano.
export function mergeShopping(previous = [], fresh = []) {
  const checked = new Set(previous.filter(i => i.checked).map(i => i.id));
  const manual = previous.filter(i => i.manual);
  return [...fresh.map(i => ({ ...i, checked: checked.has(i.id) })), ...manual];
}

// Voce aggiunta a mano ("Detersivo", "Caffè 250 g").
export const manualItem = (text, now = Date.now()) => {
  const name = String(text || "").trim().slice(0, 120);
  return name ? { id: `manual:${now}`, name, text: "", qty: null, unit: null, aisle: aisleOf(name), manual: true, checked: false } : null;
};

// Testo da condividere (WhatsApp, note): reparti in maiuscolo, voci non spuntate.
export function shoppingText(items, title = "Lista della spesa") {
  const lines = [title];
  for (const [key, label] of AISLES) {
    const open = items.filter(i => i.aisle === key && !i.checked);
    if (!open.length) continue;
    lines.push("", label.toUpperCase(), ...open.map(i => `- ${i.name}${i.text ? ` ${i.text}` : ""}`));
  }
  return lines.join("\n");
}

// Porzione di frutta dalla tabella del piano: suggerimento "es. Mela 150 g".
export function portionHint(content, name) {
  if (!/frutt|verdur/i.test(name)) return null;
  const table = (content?.portionTables || []).find(t => new RegExp(/frutt/i.test(name) ? "frutt" : "verdur", "i").test(t.title));
  if (!table?.entries?.length) return null;
  return table.entries.slice(0, 3).map(e => `${e.name} ${e.qty} ${e.unit}`).join(", ");
}
