// Foto di una tavola (Nave 25/12): il bicchiere vicino non è per forza mio. Si sceglie prima dei valori.
import { describe, expect, it } from "vitest";
import { cleanItems, validateEstimate } from "../supabase/functions/_shared/mealAi.js";
import { chosenItems, openQuestions, toChoices } from "../src/lib/offPlan.js";

const v = { kcal: 400, carbs_g: 50, protein_g: 6, fat_g: 20 };
const raw = { items: [
  { name: "Pandoro", catalog_query: "pandoro", grams: 110, served: "main", per100: v, confidence: "low" },
  { name: "Pandoro", catalog_query: "pandoro", grams: 100, served: "nearby", per100: v },
  { name: "Vino rosso", catalog_query: "vino rosso", grams: 125, served: "nearby", per100: null },
], clarifications: [
  { question: "Il vino era dolce?", about: "Vino rosso", options: ["Sì", "No"] },
  { question: "Che ripieno aveva?", about: "Inventato", options: ["Crema", "Nessuno"] },
] };

describe("cosa è mio nella foto", () => {
  const est = validateEstimate(raw, { photos: 1 });
  it("ciò che è vicino resta separato dal piatto, anche se è lo stesso alimento", () => {
    expect(est.items.map(i => [i.name, i.grams, Boolean(i.nearby)])).toEqual([["Pandoro", 110, false], ["Pandoro", 100, true], ["Vino rosso", 125, true]]);
    expect(est.clarifications.map(c => c.about)).toEqual(["Vino rosso", undefined]);
  });
  it("senza foto tutto ciò che è scritto è dell'atleta", () => {
    expect(validateEstimate(raw, { text: "x" }).items.some(i => i.nearby)).toBe(false);
  });
  it("parte scelto solo il piatto, e le domande sul resto spariscono", () => {
    const list = toChoices(est.items);
    expect(list.map(i => i.mine)).toEqual([true, false, false]);
    expect(openQuestions(est.clarifications, list).map(q => q.question)).toEqual(["Che ripieno aveva?"]);
    list[2].mine = true;
    expect(openQuestions(est.clarifications, list)).toHaveLength(2);
    expect(chosenItems(list).map(i => i.name)).toEqual(["Pandoro", "Vino rosso"]);
  });
  it("un peso corretto vale come detto dall'atleta e passa i controlli del server", () => {
    const list = toChoices(est.items);
    list[0].grams = 135;
    const [p] = chosenItems(list);
    expect(p).toMatchObject({ grams: 135, quantity_label: "135 g", quantity_source: "stated" });
    expect(p).not.toHaveProperty("mine");
    expect(cleanItems([p])[0]).toMatchObject({ grams: 135, quantity_source: "stated" });
    list[0].grams = 0;
    expect(chosenItems(list)).toEqual([]);
  });
});
