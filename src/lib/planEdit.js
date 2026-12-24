// Modifiche del coach al piano alimentare (solo sulle bozze): alternative aggiunte ai gruppi del pasto.
// Le chiavi esistenti non cambiano, così il diario dei pasti resta leggibile fra una versione e l'altra.

const mapGroup = (content, groupKey, fn) => ({
  ...content,
  dayTypes: (content.dayTypes || []).map(d => ({
    ...d,
    meals: d.meals.map(m => ({ ...m, groups: m.groups.map(g => (g.key === groupKey ? fn(g) : g)) })),
  })),
});

export const COACH_NOTE = "Alternativa aggiunta dal coach.";

// Aggiunge un alimento come alternativa del gruppo. Ignora un doppione dello stesso alimento.
export function addAlternative(content, groupKey, { name, grams, foodId = null }) {
  return mapGroup(content, groupKey, g => {
    if (g.options.some(o => o.foodId && o.foodId === foodId)) return g;
    let i = g.options.length + 1;
    while (g.options.some(o => o.key === `${g.key}.c${i}`)) i++;
    const option = {
      key: `${g.key}.c${i}`, isDefault: false, addedBy: "coach", foodId,
      components: [{ name, qty: grams, unit: "g", raw: `${name} ${grams}g` }],
      notes: [COACH_NOTE], maxPerWeek: null,
    };
    return { ...g, options: [...g.options, option] };
  });
}

// Toglie un'alternativa aggiunta dal coach (quelle lette dal PDF restano).
export const removeAlternative = (content, groupKey, optionKey) =>
  mapGroup(content, groupKey, g => ({ ...g, options: g.options.filter(o => o.key !== optionKey || o.addedBy !== "coach") }));

export const countCoachAlternatives = content =>
  (content?.dayTypes || []).flatMap(d => d.meals.flatMap(m => m.groups.flatMap(g => g.options))).filter(o => o.addedBy === "coach").length;

// ---------------------------------------------------------------- Modifiche rapide (Nave 19/12)
// Piccoli ritocchi senza rifare il piano: grammi, alimenti, alternative, spuntini interi, ricette e integratori.

const mapMeals = (content, fn) => ({
  ...content,
  dayTypes: (content.dayTypes || []).map(d => ({ ...d, meals: fn(d.meals, d) })),
});
const freeKey = (taken, prefix) => { let i = 1; while (taken.has(`${prefix}${i}`)) i++; return `${prefix}${i}`; };
const allGroupKeys = content => new Set((content.dayTypes || []).flatMap(d => d.meals.flatMap(m => m.groups.map(g => g.key))));
const grammed = c => c.unit === "g" || c.unit === "ml";
export const EDIT_NOTE = "Grammi ritoccati dal coach.";

// Cambia la quantità di un alimento (solo grammi o ml). Il totale stampato da Fiber non si ricalcola: lo si dice.
export function setQty(content, groupKey, optionKey, index, qty) {
  const n = Number(qty);
  if (!(n > 0) || n > 5000) return content;
  return mapGroup(content, groupKey, g => ({
    ...g,
    options: g.options.map(o => {
      if (o.key !== optionKey && o.variantOf !== optionKey) return o;
      // L'equivalente dell'olio segue i grammi dell'olio in proporzione (tidyPlan.js); il resto è uguale all'originale.
      const from = Number(g.options.find(x => x.key === optionKey)?.components[index]?.qty);
      return { ...o, edited: true, components: o.components.map((c, i) => {
        if (i !== index || !grammed(c)) return c;
        const value = o.variantOf && i === o.variantPart ? Math.round((Number(c.qty) * n) / from) : Math.round(n * 10) / 10;
        return { ...c, qty: value, raw: `${c.name} ${value}${c.unit}` };
      }) };
    }),
  }));
}

// Toglie un'alternativa qualsiasi (anche letta dal PDF); la prima scelta resta finché ce n'è almeno un'altra.
export const removeOption = (content, groupKey, optionKey) =>
  mapGroup(content, groupKey, g => (g.options.filter(o => !o.variantOf).length < 2 ? g : { ...g, options: g.options.filter(o => o.key !== optionKey && o.variantOf !== optionKey) }));

// Toglie un alimento (gruppo) dal pasto in tutti i tipi di giorno in cui compare con questa chiave.
export const removeGroup = (content, groupKey) =>
  mapMeals(content, meals => meals.map(m => ({ ...m, groups: m.groups.filter(g => g.key !== groupKey) })));

// Aggiunge un alimento al pasto (solo in quel tipo di giorno).
export function addGroup(content, dayKey, mealKey, { name, grams, foodId = null }) {
  const keys = allGroupKeys(content);
  return mapMeals(content, (meals, d) => (d.key !== dayKey ? meals : meals.map(m => {
    if (m.key !== mealKey) return m;
    const key = freeKey(keys, `${m.key}.x`);
    const option = { key: `${key}.c1`, isDefault: true, addedBy: "coach", foodId,
      components: [{ name, qty: grams, unit: "g", raw: `${name} ${grams}g` }], notes: [], maxPerWeek: null };
    return { ...m, groups: [...m.groups, { key, options: [option], addedBy: "coach" }] };
  })));
}

// Spuntino intero: si aggiunge vuoto (poi gli alimenti) o si toglie.
export function addMeal(content, dayKey, name) {
  const title = String(name || "").trim();
  if (!title) return content;
  const keys = new Set((content.dayTypes || []).flatMap(d => d.meals.map(m => m.key)));
  const key = freeKey(keys, `${dayKey}.m`);
  return mapMeals(content, (meals, d) => (d.key !== dayKey ? meals : [...meals, { key, name: title, groups: [], notes: [], addedBy: "coach" }]));
}
export const removeMeal = (content, dayKey, mealKey) =>
  mapMeals(content, (meals, d) => (d.key !== dayKey ? meals : meals.filter(m => m.key !== mealKey)));

// Ricetta del coach come alternativa: l'atleta la tocca e si apre la ricetta.
export const RECIPE_NOTE = "Ricetta consigliata dal coach.";
export function addRecipeAlternative(content, groupKey, recipe) {
  return mapGroup(content, groupKey, g => {
    if (g.options.some(o => o.recipeId === recipe.id)) return g;
    let i = g.options.length + 1;
    while (g.options.some(o => o.key === `${g.key}.c${i}`)) i++;
    const option = { key: `${g.key}.c${i}`, isDefault: false, addedBy: "coach", recipeId: recipe.id,
      components: [{ name: recipe.title, qty: 1, unit: "porzione", raw: `${recipe.title} 1 porzione` }],
      notes: [RECIPE_NOTE], maxPerWeek: null };
    return { ...g, options: [...g.options, option] };
  });
}

// Integratori, separati dalla dieta: si cambiano anche quando la dieta resta la stessa.
const supplementRaw = s => `${s.name}: ${[s.dose?.qty != null ? `${s.dose.qty} ${s.dose.unit || ""}`.trim() : "", s.instructions].filter(Boolean).join(" ")}`;
export function setSupplements(content, list) {
  const clean = (list || []).filter(s => String(s.name || "").trim()).map(s => {
    const out = { ...s, name: String(s.name).trim() };
    if (out.weekdays && !out.weekdays.length) delete out.weekdays;
    if (out.schedule !== "weekdays") delete out.weekdays;
    if (!out.raw || out.editedByCoach) out.raw = supplementRaw(out);
    return out;
  });
  return { ...content, supplements: clean };
}
