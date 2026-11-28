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
