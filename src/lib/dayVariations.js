// «Variazioni di oggi» (Nave 24/12): alleggerire o cambiare i pasti di un giorno solo, senza toccare il piano.
// Ogni variazione è una sostituzione nel diario del pasto (stessi conti di sempre): stesso alimento con altri grammi
// (by: "quantita"), 0 g se non mangiato (skipped), oppure un altro alimento. Il riassunto del giorno per il coach
// sta in una riga del diario a parte (DAY_KEY), solo come nota: non è un pasto e non entra in nessun conteggio.
import { composedMacros, composedNames, composedOf, effectiveMeal, isAdded, partKey, sameFood, settleCompensation, swapQty, swapsOf } from "./dayPlan.js";
import { formatQty } from "./fiber/planDay.js";
import { macroDelta, noSwap, portion, swapGrams } from "./substitution.js";
import { freeTextGroup, fruitBase, groupTitle, textOf } from "./mealChecklist.js";

export const DAY_KEY = "giornata";
export const DAY_NAME = "Variazioni della giornata";
export const NO_VALUES = { kcal: null, carbs_g: null, protein_g: null, fat_g: null };
const customOf = v => (v && typeof v === "object" ? v.custom : null);

// Gli alimenti di un pasto, uno per riga, con la variazione già registrata (sw).
export function mealFoods(meal, choices = {}, fruitTable = null) {
  if (!meal || composedOf(choices)) return [];
  const printed = meal.printed || null;
  return meal.groups.flatMap(g => {
    const sw = customOf(choices[g.key]);
    const option = g.options.find(o => o.key === (sw?.optionKey || choices[g.key])) || g.options[0];
    if (!option) return [];
    if (freeTextGroup(g)) {
      const veg = groupTitle(g) === "Verdura";
      const c = option.components[0];
      const base = veg ? { ...c, name: textOf(choices[g.key]) || "Verdura" } : fruitBase(g, choices[g.key], fruitTable);
      // La verdura non ha valori affidabili senza sapere quale: si varia senza ricalcolare le calorie.
      return [{ key: g.key, optionKey: option.key, first: true, name: base.name, component: base, grams: swapGrams(base), qty: formatQty(base), sw, title: veg ? "Verdura" : "Frutta", noValues: veg }];
    }
    const first = option === g.options[0];
    const many = option.components.length > 1;
    return option.components.map((c, i) => {
      const key = many ? partKey(g.key, i) : g.key;
      const own = many ? customOf(choices[key]) : sw;
      // Un'opzione composta sostituita per intero è una riga sola: la sostituzione vale per tutto il gruppo.
      if (many && sw) return i ? null : { key: g.key, optionKey: option.key, first, name: sw.replaces.name, component: { name: sw.replaces.name, qty: sw.replaces.grams, unit: "g" }, grams: sw.replaces.grams, qty: `${sw.replaces.grams} g`, sw, title: groupTitle(g) };
      return { key, optionKey: option.key, first, ...(many ? { part: i } : {}), name: c.name, component: c, grams: swapGrams(c), qty: formatQty(c),
        sw: own && (!many || own.optionKey === option.key) ? own : null, title: groupTitle(many ? { options: [{ components: [c] }] } : g),
        // Le altre scelte del gruppo valgono quanto questa: servono a stimare i valori se il catalogo non ce l'ha.
        equals: many ? [] : g.options.filter(o => o !== option && o.components.length === 1 && swapGrams(o.components[0])).map(o => o.components[0]) };
    }).filter(Boolean);
  }).filter(f => !noSwap(f.name)).map(f => ({ ...f, printed }));
}

// Tolto o ridotto senza sapere quanto vale.
export const lacksValues = sw => Boolean(sw && (sw.skipped || sameFood(sw)) && (sw.replaces?.per100?.kcal ?? null) === null);

// Un alimento non può portare più di quello che il piano conta per tutto il pasto: il catalogo dà 8 g di grassi ai grissini
// di uno spuntino che ne ha 1. L'eccesso si toglie, con la sua energia, così le calorie in meno sono quelle vere.
export function withinMeal(per100, grams, printed) {
  if (!per100 || !(grams > 0) || !printed) return per100 || null;
  const out = { ...per100 };
  for (const [key, k, energy] of [["carbs_g", "carbs", 4], ["protein_g", "protein", 4], ["fat_g", "fat", 9]]) {
    const has = per100[key], max = printed[k];
    if (has === null || has === undefined || max === null || max === undefined || max === "") continue;
    const top = (Number(max) * 100) / grams;
    if (!(Number(has) > top)) continue;
    out[key] = Math.round(top * 100) / 100;
    if (out.kcal !== null && out.kcal !== undefined) out.kcal = Math.max(0, Math.round((Number(out.kcal) - (Number(has) - top) * energy) * 10) / 10);
  }
  return out;
}

// La variazione da registrare. edit: null = come da piano, { skipped }, { grams }, { swap } (un altro alimento).
export function foodChange(food, edit, ref = null) {
  // Una variazione salvata quando i valori non c'erano li prende adesso (Nave 24/12: la crema di frutta secca tolta a colazione).
  if (edit === undefined && ref && lacksValues(food.sw)) return foodChange(food, food.sw.skipped ? { skipped: true } : { grams: food.sw.grams }, ref);
  if (edit === undefined) return food.sw || null;
  if (!edit) return null;
  const at = { optionKey: food.optionKey, ...(food.part === undefined ? {} : { part: food.part }) };
  if (edit.swap) return { ...edit.swap, ...at };
  // Grammi di un alimento già sostituito: resta la sostituzione, con l'altra quantità.
  if (edit.grams && food.sw && !food.sw.skipped && !sameFood(food.sw)) return { ...food.sw, grams: edit.grams, by: edit.grams === food.sw.grams ? food.sw.by : food.sw.by === "ricalibra" ? "quantita" : "manual" };
  const per100 = withinMeal(ref?.per100, food.grams, food.printed) || (food.sw && (food.sw.skipped || sameFood(food.sw)) ? food.sw.replaces.per100 : null) || NO_VALUES;
  const replaces = { name: food.name, grams: food.grams, per100, refName: ref?.food?.name || "", ...(ref?.estimated ? { estimated: true } : {}), ...(food.grams ? {} : { label: food.qty }) };
  if (edit.skipped) return { foodId: null, versionId: null, source: null, name: food.name, grams: 0, unit: "g", by: "non-mangiato", skipped: true, per100, replaces, ...at };
  if (!edit.grams || !food.grams || edit.grams === food.grams) return null;
  return { foodId: ref?.food?.id || null, versionId: ref?.food?.version_id || null, source: ref?.food?.source || null, name: food.name, grams: edit.grams,
    unit: "g", by: "quantita", per100, replaces, ...at };
}

// Le scelte del pasto con dentro le variazioni: changes = [[food, sostituzione o null], ...].
export function withChanges(choices = {}, changes = []) {
  const out = { ...choices };
  for (const [food, sw] of changes) {
    if (sw) out[food.key] = { custom: sw };
    // Tornando al piano resta l'alternativa del piano che si era scelta, non la prima.
    else if (customOf(out[food.key])) { if (food.part === undefined && !food.first) out[food.key] = food.optionKey; else delete out[food.key]; }
  }
  return settleCompensation(choices, out);
}

const MACROS = ["kcal", "carbs_g", "protein_g", "fat_g"];
export function changesDelta(swaps) {
  const out = { kcal: 0, carbs_g: 0, protein_g: 0, fat_g: 0, missing: 0 };
  for (const sw of swaps) {
    const d = macroDelta(sw.replaces?.per100, sw.replaces?.grams, sw.per100, sw.grams);
    if (d.kcal === null) out.missing++;
    for (const k of MACROS) out[k] += d[k] ?? 0;
  }
  for (const k of MACROS) out[k] = Math.round(out[k]);
  return out;
}

export const changeText = sw => (sw.skipped ? `senza ${sw.name} (${swapQty(sw)})`
  : isAdded(sw) ? `${sw.name} ${sw.grams} g in più`
  : sameFood(sw) || sw.by === "ricalibra" ? `${sw.name} ${sw.grams} g invece di ${swapQty(sw)}`
  : `${sw.name} ${sw.grams} g al posto di ${sw.replaces?.name} ${swapQty(sw)}`);
export const signedKcal = v => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v)} kcal`;

// Un pasto sostituito per intero (fuori piano o composto dall'atleta, Nave 24/12): i piatti scelti al posto di tutto
// quello che il piano prevede. I «non mangiato» segnati a parte sui singoli alimenti non contano due volte.
export function replacedMeal(meal, choices) {
  const composed = composedOf(choices);
  if (!composed) return null;
  const now = composedMacros(composed), plan = meal?.printed || composed.offPlan?.planned;
  const diff = k => Math.round(now[k] - (Number(plan?.[k]) || 0));
  const known = Boolean(Number(plan?.kcal));
  return { names: composedNames(composed), offPlan: Boolean(composed.offPlan), macros: now,
    delta: known ? { kcal: diff("kcal"), carbs_g: diff("carbs"), protein_g: diff("protein"), fat_g: diff("fat") } : null };
}
// Differenza di tutta la giornata: alimenti cambiati uno per uno più pasti sostituiti per intero.
export function dayDelta(meals) {
  const out = changesDelta(meals.flatMap(m => m.swaps));
  for (const { replaced } of meals) {
    if (!replaced) continue;
    if (!replaced.delta) out.missing++;
    else for (const k of MACROS) out[k] += replaced.delta[k];
  }
  return out;
}

// Riassunto per il coach nella nota del giorno; la nota scritta dall'atleta sta sotto e resta sua.
export const SUMMARY_PREFIX = "Rispetto al piano:";
export function daySummary(meals) {
  const varied = meals.filter(m => m.swaps.length || m.replaced);
  if (!varied.length) return "";
  const d = dayDelta(varied);
  // Solo quanto e quali pasti (Nave 24/12): il dettaglio il coach lo apre pasto per pasto (dayDetail.js).
  const missing = d.missing ? ` (${d.missing} ${d.missing === 1 ? "alimento" : "alimenti"} senza valori)` : "";
  return `${SUMMARY_PREFIX} ${signedKcal(d.kcal)}${missing}. Cambiati: ${varied.map(m => m.name).join(", ")}`;
}
export const ownNote = note => String(note || "").split("\n").filter(l => !l.startsWith(SUMMARY_PREFIX)).join("\n").trim();
export const dayNote = (own, summary) => [String(own || "").trim(), summary].filter(Boolean).join("\n").slice(0, 1000);

// Le variazioni già registrate nella giornata, per la riga in Nutrizione.
export const daySwaps = (content, meals = [], logs = []) => meals.map(meal => {
  const log = logs.find(l => l.kind === "meal" && l.item_key === meal.key);
  if (!log || log.status === "skipped") return { name: meal.name, swaps: [], replaced: null };
  const replaced = replacedMeal(meal, log.choices);
  return { name: meal.name, replaced, swaps: replaced ? [] : swapsOf(effectiveMeal(content, meal, log.choices), log.choices) };
});
export function dayChanges(content, meals = [], logs = []) {
  const varied = daySwaps(content, meals, logs);
  return { count: varied.reduce((n, m) => n + m.swaps.length, 0), replaced: varied.filter(m => m.replaced).map(m => m.name), delta: dayDelta(varied), note: ownNote(logs.find(l => l.item_key === DAY_KEY)?.note) };
}

// Il riassunto del giorno quando un pasto cambia da un'altra parte (rimesso come da piano, saltato, mangiato altro).
// Ritorna la nota da scrivere, "" se la riga non serve più, null se non c'è niente da aggiornare.
export function refreshedNote(content, meals, logs) {
  const row = logs.find(l => l.item_key === DAY_KEY);
  if (!row || !String(row.note).split("\n").some(l => l.startsWith(SUMMARY_PREFIX))) return null;
  const next = dayNote(ownNote(row.note), daySummary(daySwaps(content, meals, logs)));
  return next === row.note ? null : next;
}

// «Cena sostituita · 5 alimenti cambiati», per la riga in Nutrizione.
export const changesLabel = ({ count = 0, replaced = [] }) => [
  replaced.length === 1 ? `${replaced[0]}: altro al posto del piano` : replaced.length ? `${replaced.length} pasti sostituiti` : "",
  count ? `${count} ${count === 1 ? "alimento cambiato" : "alimenti cambiati"}` : ""].filter(Boolean).join(" · ");

// «Metà»: arrotondata come si pesa in cucina.
export const halfOf = grams => Math.max(1, grams < 40 ? Math.round(grams / 2) : Math.round(grams / 10) * 5);
// Le calorie di una o più variazioni, dicendo quando sono una stima o mancano: mai «±0 kcal» per un alimento senza valori.
export function kcalText(swaps) {
  const d = changesDelta(swaps);
  if (d.missing && d.missing === swaps.length) return "calorie non calcolate";
  const about = swaps.some(sw => sw.replaces?.estimated) ? "circa " : "";
  return `${about}${signedKcal(d.kcal)}${d.missing ? ` (${d.missing} senza valori)` : ""}`;
}
export const kcalOf = (per100, grams) => { const v = portion(per100, grams).kcal; return v === null ? null : Math.round(v); };
