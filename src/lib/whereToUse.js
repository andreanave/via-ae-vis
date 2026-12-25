// "Dove lo uso?" (Nave 8/12): un alimento cercato o scansionato diventa una proposta concreta sul piano.
// Per ogni pasto del piano si cerca il gruppo in cui l'alimento può entrare al posto di quello previsto,
// con la grammatura che tiene uguale il macro del ruolo e le stesse regole delle sostituzioni
// (ruolo del gruppo, pasto sensato, tolleranze). Niente di cablato su una dieta precisa.
import { componentGrams, equivalentGrams, macroDistance } from "./substitution.js";
import { anchorMacro, coversRole, fitsMeal, judgeSwap, slotRole } from "./foodRules.js";
import { ownComponents } from "./fiber/tidyPlan.js";
import { anyNutCream, pureNutCream } from "./nutCreams.js";
import { practice } from "./practice.js";
import { freeTextGroup, groupTitle } from "./mealChecklist.js";

const MEAL_ORDER = [/colazion/i, /spuntin.*matt|metà mattin|meta mattin/i, /pranzo/i, /spuntin|merend|pre.?(work|allen)|post.?(work|allen)/i, /cena/i];
const mealRank = name => { const i = MEAL_ORDER.findIndex(re => re.test(name || "")); return i < 0 ? 9 : i; };

// Ogni alimento del piano con grammatura, nel suo gruppo e pasto. Per le opzioni con più alimenti
// il ruolo viene dal nome del singolo alimento, non dal titolo del gruppo.
export function planSlots(content) {
  const out = [];
  for (const d of content?.dayTypes || []) for (const m of d.meals || []) for (const g of m.groups || []) {
    const title = groupTitle(g);
    if (freeTextGroup(g)) { out.push({ day: d.key, meal: m, group: g, title, free: true, component: g.options[0].components[0] }); continue; }
    for (const o of g.options || []) for (const c of ownComponents(o)) {
      const grams = componentGrams(c);
      if (!grams || !c.name) continue;
      out.push({ day: d.key, meal: m, group: g, title: (o.components.length > 1 ? "" : title), groupLabel: title, option: o, component: c, grams });
    }
  }
  return out;
}

// Nomi degli alimenti del piano di cui servono i valori per 100 g: solo quelli dove l'alimento può avere senso.
export function namesToCheck(content, food) {
  const names = new Set();
  for (const s of planSlots(content)) {
    if (s.free) continue;
    const role = slotRole({ groupTitle: s.title, name: s.component.name });
    if (coversRole(food.per100, role) && fitsMeal(food.name, s.meal.name, s.component.name)) names.add(s.component.name);
  }
  return [...names];
}

/**
 * Proposte per un alimento: { food: { name, per100 }, content, refs: { nomeNelPiano: per100 | null } }.
 * Torna una riga per pasto (i giorni A/B con lo stesso pasto si uniscono), la migliore per quel pasto:
 * { mealName, mealKey, days, replaces, planGrams, grams, by, level, deltas, groupLabel } oppure, per frutta e verdura
 * scritte libere nel piano, { free: true, mealName, groupLabel, qty }.
 */
export function whereToUse({ food, content, refs = {} }) {
  if (!food?.per100 || !content) return [];
  const ownRole = slotRole({ name: food.name, per100: food.per100 });
  const best = new Map();
  const keep = (key, row) => {
    const prev = best.get(key);
    if (!prev) { best.set(key, { ...row, days: [row.day] }); return; }
    if (!prev.days.includes(row.day)) prev.days.push(row.day);
    if (row.score < prev.score) best.set(key, { ...row, days: prev.days });
  };
  for (const s of planSlots(content)) {
    if (s.free) {
      const kind = /^verdur/i.test(s.title) ? "veg" : "fruit";
      if (ownRole !== kind) continue;
      keep(`${s.meal.name}|free`, { free: true, day: s.day, mealName: s.meal.name, mealKey: s.meal.key, groupLabel: s.title,
        qty: s.component.qty ? `${s.component.qty} ${s.component.unit || ""}`.trim() : "", score: 0, level: "ok" });
      continue;
    }
    // Con le sole alternative concordate l'app non propone scambi: li mette il coach nel piano.
    if (practice().nutrition.swaps === "agreed") continue;
    // «Crema di frutta secca» nel piano = una qualunque: quella di mandorle è già l'alimento previsto, stessi grammi.
    if (anyNutCream(s.component.name) && pureNutCream({ name: food.name, ...food.per100 })) {
      keep(`${s.meal.name}`, { day: s.day, mealName: s.meal.name, mealKey: s.meal.key, groupLabel: s.groupLabel, role: "fat", same: true,
        replaces: s.component.name, planGrams: s.grams, grams: s.grams, by: "fat_g", level: "ok", warn: [], deltas: {}, score: -1 });
      continue;
    }
    const original = refs[s.component.name];
    if (!original) continue;
    const role = slotRole({ groupTitle: s.title, name: s.component.name, per100: original });
    const anchor = anchorMacro(role);
    const eq = equivalentGrams(original, s.grams, food.per100, anchor);
    if (!eq) continue;
    const judge = judgeSwap({ original, grams: s.grams, replacement: food.per100, newGrams: eq.grams, anchor,
      ctx: { role, mealName: s.meal.name, originalName: s.component.name, candidateName: food.name, candidateLiquid: food.basis === "ml" } });
    if (!judge.ok) continue;
    // Prima le proposte entro tolleranza, poi quelle con lo scostamento scritto; a parità, l'alimento più simile.
    const score = (judge.level === "ok" ? 0 : 1000) + macroDistance(original, food.per100);
    keep(`${s.meal.name}`, { day: s.day, mealName: s.meal.name, mealKey: s.meal.key, groupLabel: s.groupLabel, role,
      replaces: s.component.name, planGrams: s.grams, grams: eq.grams, by: eq.by, level: judge.level, warn: judge.warn || [], deltas: judge.deltas, score });
  }
  return [...best.values()].sort((a, b) => mealRank(a.mealName) - mealRank(b.mealName) || a.mealName.localeCompare(b.mealName, "it"))
    .map(({ score, day, ...r }) => ({ ...r, days: r.days.sort() })); // eslint-disable-line no-unused-vars
}
