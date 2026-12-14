// Pasto fuori piano (Nave 13/12): da una descrizione, una foto o dai valori scritti a mano a una lista di alimenti
// con grammi e valori, da confermare. I valori vengono, in quest'ordine: etichetta o catalogo verificato,
// catalogo interno, stima provvisoria dell'IA. Le stime non entrano mai nel catalogo condiviso.
import { matchFood } from "./foodMatch.js";
import { sourceRank } from "./foodRules.js";
import { COMPOSED, EXTRA_PREFIX } from "./dayPlan.js";

export const OFF_PLAN_VERSION = 1;
export const CONFIDENCE_LABEL = { high: "alta", medium: "media", low: "bassa" };
// Fonte mostrata accanto a ogni alimento.
export const SOURCE_LABEL = {
  label: "Etichetta", manufacturer: "Produttore", verified: "Catalogo verificato", catalog: "Catalogo",
  off: "Open Food Facts", ai: "Stima IA", manual: "Scritto da te", standard: "Porzione standard",
};

// ── Lettura locale del testo (senza IA) ─────────────────────────────────────────────────────────────
// "una pizza margherita, una coca cola e un tiramisù" -> pezzi da cercare nel catalogo.
// Le quantità scritte ("200 g", "330 ml") valgono; quelle a parole usano porzioni tipiche, segnate come tali.
const UNITS = [
  [/\blattin[ae]\b/i, 330, "1 lattina"],
  [/\bbottigliett[ae]\b/i, 500, "1 bottiglietta"],
  [/\bbicchier[ei]\b/i, 200, "1 bicchiere"],
  [/\bfett[ae]\b/i, 30, "1 fetta"],
  [/\bcucchiain[oi]\b/i, 5, "1 cucchiaino"],
  [/\bcucchia[io]\b|\bcucchiai\b/i, 10, "1 cucchiaio"],
  [/\bvasett[oi]\b/i, 125, "1 vasetto"],
  [/\bporzion[ei]\b/i, null, "1 porzione"],
];
const PLURAL = { lattina: "lattine", bottiglietta: "bottigliette", bicchiere: "bicchieri", fetta: "fette", cucchiaino: "cucchiaini", cucchiaio: "cucchiai", vasetto: "vasetti", porzione: "porzioni" };
// Porzioni tipiche dei piatti che si mangiano più spesso fuori (grammi, indicativi).
export const STANDARD_PORTIONS = [
  [/pizza/i, 320], [/tiramis/i, 120], [/\bcoca\b|\bcola\b|aranciata|bibita|chinotto/i, 330], [/birr[ae]/i, 400], [/vin[oi]/i, 150],
  [/gelato/i, 150], [/cornetto|brioche|croissant/i, 60], [/panino|hamburger|piadina/i, 220], [/patatine|fritte/i, 150],
  [/biscott[oi]/i, 10], [/cracker/i, 8], [/fett[ae] biscottat[ae]/i, 9], [/merendin[ae]|snack/i, 35], [/barrett[ae]/i, 40],
  [/lasagn/i, 300], [/pasta|spaghetti|penne|risotto/i, 300], [/sushi/i, 250], [/kebab/i, 350], [/torta|dolce/i, 100],
];
const NUMBERS = { un: 1, uno: 1, una: 1, "un'": 1, due: 2, tre: 3, quattro: 4, cinque: 5, mezza: 0.5, mezzo: 0.5 };
const FILLER = /\b(oggi|stasera|questa sera|ieri|a pranzo|a cena|ho mangiato|ho bevuto|mangiato|bevuto|al ristorante|in pizzeria|fuori|poi|anche|circa|più o meno|di|del|della|dei|delle|un|uno|una|un'|il|lo|la|i|gli|le)\b/gi;

export function localParse(text) {
  const parts = String(text || "").toLowerCase()
    // «e» separa due alimenti solo se dopo c'è una quantità («una pizza e una coca»), così «biscotti cioccolato e avena» resta uno.
    .split(/(?<!\d),(?!\d)|[;\n]|\s\+\s|\se\s(?=(?:\d|un\b|uno\b|una\b|un'|due\b|tre\b|quattro\b|cinque\b|mezz[ao]\b|del\b|della\b|dei\b|delle\b|degli\b))|\scon\s(?=(?:\d|un\b|uno\b|una\b|un'))|\spiù\s/)
    .map(s => s.trim()).filter(Boolean);
  const out = [];
  for (const raw of parts) {
    const grams = raw.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|gr|grammi|ml|cl|l)\b/i);
    let g = null, label = "", source = "standard";
    if (grams) {
      const n = Number(grams[1].replace(",", "."));
      const unit = grams[2].toLowerCase();
      g = Math.round(unit === "kg" || unit === "l" ? n * 1000 : unit === "cl" ? n * 10 : n);
      label = grams[0]; source = "manual";
    }
    const lead = raw.replace(/^(?:(?:oggi|stasera|ieri|a colazione|a pranzo|a cena|ho mangiato|ho bevuto|mangiato|bevuto|circa)\s+)+/i, "");
    const countWord = lead.match(/^(\d+|un'|un|uno|una|due|tre|quattro|cinque|mezza|mezzo)\b/i)?.[1]?.toLowerCase();
    const count = countWord ? Number(countWord) || NUMBERS[countWord] || 1 : 1;
    const unit = UNITS.find(([re]) => re.test(raw));
    let query = (grams ? lead.replace(grams[0], " ") : lead).trim().replace(/^(\d+|due|tre|quattro|cinque|mezz[ao])\s+/i, " ");
    for (const [re] of UNITS) query = query.replace(re, " ");
    query = query.replace(FILLER, " ").replace(/[.!?]/g, " ").replace(/\s+/g, " ").trim();
    if (query.length < 2) continue;
    if (g === null) {
      const per = unit?.[1] ?? STANDARD_PORTIONS.find(([re]) => re.test(query))?.[1] ?? 100;
      g = Math.round(per * count);
      const piece = !unit && STANDARD_PORTIONS.find(([re]) => re.test(query))?.[1] <= 40;
      label = unit ? (count === 1 ? unit[2] : `${count} ${PLURAL[unit[2].slice(2)] || unit[2].slice(2)}`) : count !== 1 ? `${count} ${piece ? "pezzi" : "porzioni"}` : "porzione tipica";
    }
    out.push({ name: query.charAt(0).toUpperCase() + query.slice(1), catalog_query: query, grams: g, quantity_label: label,
      quantity_source: source === "manual" ? "stated" : "standard", confidence: source === "manual" ? "high" : "low", uncertainties: [], per100: null, state: null });
  }
  return out;
}

// ── Valori dal catalogo, altrimenti dall'IA ─────────────────────────────────────────────────────────
const per100Of = f => ({ kcal: Number(f.kcal), carbs_g: Number(f.carbs_g) || 0, protein_g: Number(f.protein_g) || 0, fat_g: Number(f.fat_g) || 0 });
const catalogSource = f => (f.source === "label" || f.source === "manufacturer" ? f.source : f.status === "verified" ? "verified" : "catalog");

// Per ogni alimento stimato cerca la voce del catalogo; se l'abbinamento è incerto tiene la stima e propone le voci simili.
// search(q) -> righe di search_foods. Nessun id arriva dal modello: gli id vengono solo dal catalogo.
export async function resolveItems(items, search) {
  const out = [];
  for (const it of items) {
    let ranked = [];
    try {
      const [m] = await matchFood(it.catalog_query || it.name, search);
      ranked = (m?.candidates || []).filter(c => c.food.kcal !== null && c.food.kcal !== undefined)
        .sort((a, b) => (b.score - a.score > 0.05 ? 1 : a.score - b.score > 0.05 ? -1 : 0) || sourceRank(a.food.source) - sourceRank(b.food.source));
    } catch { ranked = []; }
    const top = ranked[0];
    // Stato coerente: riso crudo e riso cotto non sono lo stesso alimento.
    const stateOk = f => !it.state || !f.state || f.state === it.state || (it.state === "prepared" && f.state !== "raw");
    const good = top && top.score >= 0.6 && stateOk(top.food) ? top.food : null;
    const alternatives = ranked.filter(c => c.score >= 0.35 && c.food !== good).slice(0, 3).map(c => c.food);
    out.push(good
      ? { ...base(it), foodId: good.id, versionId: good.version_id || null, catalogName: [good.name, good.brand].filter(Boolean).join(" · "),
          per100: per100Of(good), source: catalogSource(good), aiPer100: it.per100 || null, alternatives }
      : { ...base(it), foodId: null, versionId: null, per100: it.per100 || null, source: it.per100 ? "ai" : null, alternatives });
  }
  return out;
}
const base = it => ({
  key: `${it.catalog_query || it.name}-${Math.random().toString(36).slice(2, 8)}`,
  name: it.name, grams: it.grams, quantityLabel: it.quantity_label || "", quantitySource: it.quantity_source || "estimated",
  confidence: it.confidence || "low", uncertainties: it.uncertainties || [], state: it.state || null,
});

// Un alimento scelto dal catalogo al posto di quello stimato (o aggiunto a mano).
export const fromCatalog = (food, grams = 100, prev = null) => ({
  key: prev?.key || `${food.id}-${Math.random().toString(36).slice(2, 8)}`,
  name: prev?.name || [food.name, food.brand].filter(Boolean).join(" · "),
  catalogName: [food.name, food.brand].filter(Boolean).join(" · "),
  grams: prev?.grams ?? grams, quantityLabel: prev?.quantityLabel || "", quantitySource: prev ? prev.quantitySource : "stated",
  confidence: "high", uncertainties: prev?.uncertainties || [], state: food.state || null,
  foodId: food.id, versionId: food.version_id || null, per100: per100Of(food), source: catalogSource(food), alternatives: [], corrected: Boolean(prev),
});

// Un prodotto di Open Food Facts (con i valori dell'etichetta) quando nel catalogo non c'è: resta nel diario, non entra nel catalogo.
export const fromOff = (hit, grams = 100, prev = null) => {
  const v = hit.prefill.values;
  const label = [hit.name, hit.brand].filter(Boolean).join(" · ");
  return {
    key: prev?.key || `off-${hit.code}-${Math.random().toString(36).slice(2, 8)}`,
    name: prev?.name || label, catalogName: label,
    grams: prev?.grams ?? grams, quantityLabel: prev?.quantityLabel || "", quantitySource: prev ? prev.quantitySource : "stated",
    confidence: "high", uncertainties: prev?.uncertainties || [], state: null,
    foodId: null, versionId: null, per100: { kcal: Number(v.kcal), carbs_g: Number(v.carbs_g) || 0, protein_g: Number(v.protein_g) || 0, fat_g: Number(v.fat_g) || 0 },
    source: "off", alternatives: [], corrected: Boolean(prev),
  };
};

// Valori di un alimento per i suoi grammi.
export function itemMacros(i) {
  if (i.total) return { ...i.total };
  if (!i.per100) return null;
  const k = x => ((Number(i.per100[x]) || 0) * (Number(i.grams) || 0)) / 100;
  return { kcal: Math.round(k("kcal")), carbs: Math.round(k("carbs_g")), protein: Math.round(k("protein_g")), fat: Math.round(k("fat_g")) };
}
export function totals(items) {
  const t = { kcal: 0, carbs: 0, protein: 0, fat: 0 };
  for (const i of items) { const m = itemMacros(i); if (m) for (const k of Object.keys(t)) t[k] += m[k] || 0; }
  return t;
}
// Attendibilità del pasto: la più bassa fra quelle che pesano di più (stime IA e porzioni standard).
export function overallConfidence(items, fromModel = null) {
  if (!items.length) return "low";
  if (items.some(i => !i.per100 && !i.total)) return "low";
  const weight = c => ({ low: 0, medium: 1, high: 2 }[c] ?? 0);
  const own = items.map(i => (i.source === "ai" ? Math.min(weight(i.confidence), 1) : i.quantitySource === "stated" ? 2 : weight(i.confidence)));
  const worst = Math.min(...own);
  const fromAi = fromModel ? weight(fromModel) : 2;
  return ["low", "medium", "high"][Math.min(worst, fromAi)];
}
// Intervallo mostrato quando la stima non è alta (larghezza fissa per livello, non una precisione misurata).
export function kcalRange(kcal, confidence) {
  const spread = { low: 0.3, medium: 0.2 }[confidence];
  if (!spread || !kcal) return null;
  const r = v => Math.round(v / 10) * 10;
  return [r(kcal * (1 - spread)), r(kcal * (1 + spread))];
}
export const missingValues = items => items.filter(i => !i.per100 && !i.total);

// Il pasto confermato come lo salva il diario: lo stesso formato del pasto composto (choices["@composto"]),
// con in più offPlan. Così valori del giorno, report e diario del coach lo leggono senza altre regole.
export function toComposed(items, { mode, via, confidence, planned = null, corrected = false, aiUsed = false }) {
  return {
    items: items.map(i => ({
      foodId: i.foodId || null, versionId: i.versionId || null, name: i.name, grams: Math.round(Number(i.grams) || 0),
      per100: i.per100 || null, ...(i.total ? { total: i.total } : {}), source: i.source || "manual",
      confidence: i.confidence || null, quantitySource: i.quantitySource || null,
      ...(i.uncertainties?.length ? { uncertainties: i.uncertainties.slice(0, 3) } : {}),
    })),
    offPlan: { v: OFF_PLAN_VERSION, mode, via, confidence, aiUsed, corrected, planned, at: new Date().toISOString() },
  };
}
export const offPlanOf = choices => (choices?.[COMPOSED]?.offPlan ? choices[COMPOSED] : null);

// Chiave del diario per un pasto extra: una riga a parte, non tocca i pasti del piano.
export { EXTRA_PREFIX };
export const isExtraKey = key => String(key || "").startsWith(EXTRA_PREFIX);
export const newExtraKey = (after = "") => `${EXTRA_PREFIX}${after ? `${after}:` : ""}${Date.now().toString(36)}`;

// Id della richiesta: lo stesso tentativo ripetuto (doppio tocco) non consuma un'altra analisi.
export const requestId = () => (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`);
