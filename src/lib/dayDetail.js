// Una giornata di pasti come la legge il coach (Nave 24/12: «troppe righe, troppo incasinato»): prima quanto cambia
// rispetto al piano e quali pasti, poi il dettaglio pasto per pasto. Si ricava dalle righe del diario di quel giorno.
import { COMPOSED, EXTRA_PREFIX, OTHER_DAY, isAdded, sameFood, swapQty } from "./dayPlan.js";
import { DAY_KEY, SUMMARY_PREFIX, changesDelta, ownNote, replacedMeal } from "./dayVariations.js";
import { ESTIMATE_PREFIX } from "./mealVariations.js";

const customOf = v => (v && typeof v === "object" ? v.custom : null);
const written = note => ownNote(note).split("\n").filter(l => !l.startsWith(ESTIMATE_PREFIX)).join("\n").trim();
const swapLine = sw => (sw.skipped ? { name: sw.replaces?.name || sw.name, qty: "tolto", was: `Nel piano ${swapQty(sw)}`.trim() }
  : isAdded(sw) ? { name: sw.name, qty: `${sw.grams} g`, was: "Aggiunto per compensare" }
  : sameFood(sw) || sw.by === "ricalibra" ? { name: sw.name, qty: `${sw.grams} g`, was: `Nel piano ${swapQty(sw)}` }
  : { name: sw.name, qty: `${sw.grams} g`, was: `Al posto di ${[sw.replaces?.name, swapQty(sw)].filter(Boolean).join(" ")}` });

function mealDetail(log) {
  const base = { key: log.item_key, name: log.item_name || "Pasto", open: log.status === "open", note: written(log.note), kcal: null, missing: 0, lines: [], tag: "" };
  if (log.status === "skipped") return { ...base, tag: "Saltato" };
  const choices = log.choices || {}, composed = choices[COMPOSED];
  if (composed?.items?.length) {
    const extra = String(log.item_key).startsWith(EXTRA_PREFIX) || composed.offPlan?.mode === "extra";
    const r = replacedMeal(null, choices);
    return { ...base, tag: extra ? "In più" : composed.offPlan ? "Fuori piano" : "Composto dall'atleta", kcal: extra ? r.macros.kcal : r.delta?.kcal ?? null,
      total: r.macros.kcal, ai: Boolean(composed.offPlan?.aiUsed), lines: composed.items.map(i => ({ name: i.name, qty: i.grams ? `${i.grams} g` : "" })) };
  }
  const swaps = Object.entries(choices).filter(([k]) => !k.startsWith("@")).map(([, v]) => customOf(v)).filter(Boolean);
  const d = changesDelta(swaps);
  return { ...base, tag: choices[OTHER_DAY] ? `Pasto del giorno ${choices[OTHER_DAY]}` : "", lines: swaps.map(swapLine), missing: d.missing,
    kcal: swaps.length && d.missing < swaps.length ? d.kcal : null };
}

export function dayDetail(logs = []) {
  const rows = logs.filter(l => l.kind === "meal");
  const meals = rows.filter(l => l.item_key !== DAY_KEY).map(mealDetail).filter(m => m.tag || m.lines.length || m.note);
  const known = meals.filter(m => m.kcal !== null);
  return { note: ownNote(rows.find(l => l.item_key === DAY_KEY)?.note), meals,
    kcal: known.length ? known.reduce((n, m) => n + m.kcal, 0) : null, missing: meals.reduce((n, m) => n + m.missing, 0) };
}

// «Colazione, Pranzo, Cena saltata»: solo i nomi dei pasti toccati.
export const mealNames = meals => meals.map(m => (m.tag === "Saltato" ? `${m.name} (saltato)` : m.name)).join(", ");

// La nota di un pasto o della giornata in poche righe: quello che ha scritto l'atleta e, sotto, il riassunto.
// Accorcia anche i riassunti lunghi salvati prima.
export function shortNote(note) {
  const lines = String(note || "").split("\n");
  const day = lines.find(l => l.startsWith(SUMMARY_PREFIX)), meal = lines.find(l => l.startsWith(ESTIMATE_PREFIX));
  const summary = [];
  if (day) {
    const [, kcal = "", rest = ""] = day.match(/^Rispetto al piano: (.*? kcal)[^.]*\. (.*)$/) || [];
    const names = rest.startsWith("Cambiati: ") ? rest.slice(10) : rest.split("; ").map(x => x.split(": ")[0]).filter(x => x && x.length < 40).join(", ");
    summary.push(kcal ? `${kcal} sul piano${names ? ` · ${names}` : ""}` : day);
  }
  if (meal) summary.push(meal.slice(ESTIMATE_PREFIX.length).replace(/^ al posto di «[^»]*»\. /, "").replace(/^ pasto extra, in più rispetto al piano\. /, "").replace(/ · .*$/, "").trim());
  return { own: written(note), summary: summary.join("\n") };
}
