// Nave 21/12: valori a mano come in etichetta con i grammi mangiati, «Non l'ho mangiato» su un alimento del piano.
import { describe, expect, it } from "vitest";
import { fromOff, itemMacros, manualItem, toComposed, totals } from "../src/lib/offPlan.js";
import { composedMacros, mealSummary, withParts } from "../src/lib/dayPlan.js";
import { mealMacros } from "../src/lib/substitution.js";
import { mealVariations } from "../src/lib/mealVariations.js";

const label = { kcal: "390", protein_g: "20", carbs_g: "50", sugars_g: "18,5", fat_g: "12", sat_fat_g: "6", fiber_g: "4", salt_g: "0,3" };

describe("valori a mano dall'etichetta", () => {
  it("per 100 g chiede i grammi e fa la proporzione, con zuccheri, saturi, fibre e sale", () => {
    expect(manualItem({ name: "Panettoncino", basis: "100", grams: "", values: label }).error).toMatch(/grammi/);
    const it75 = manualItem({ name: "Panettoncino", basis: "100", grams: "75", values: label });
    expect(it75.grams).toBe(75);
    expect(itemMacros(it75)).toEqual({ kcal: 293, carbs: 38, protein: 15, fat: 9, sugars: 13.9, satFat: 4.5, fiber: 3, salt: 0.2 });
    const t = totals([it75]);
    expect(t.kcal).toBe(293);
    expect(t.sugars).toBe(13.9);
    // I grammi restano modificabili nella lista: è un alimento per 100 g, non un totale.
    expect(itemMacros({ ...it75, grams: 150 }).kcal).toBe(585);
    const saved = toComposed([it75], { mode: "extra", via: "manual", confidence: "high" });
    expect(saved.items[0].per100.sugars_g).toBe(18.5);
    expect(composedMacros(saved).kcal).toBe(293);
  });

  it("valori totali: come prima, bastano le calorie", () => {
    const tot = manualItem({ name: "Cena fuori", basis: "total", values: { kcal: "800", sugars_g: "20" } });
    expect(tot.total).toEqual({ kcal: 800, carbs: 0, protein: 0, fat: 0, sugars: 20 });
    expect(manualItem({ basis: "total", values: {} }).error).toBeTruthy();
    // Senza calorie si calcolano da 4/4/9.
    expect(manualItem({ basis: "total", values: { carbs_g: "10", protein_g: "10", fat_g: "10" } }).total.kcal).toBe(170);
  });

  it("Open Food Facts porta anche gli altri valori dell'etichetta", () => {
    const hit = { code: "1", name: "Panettone proteico", brand: "X", prefill: { values: { kcal: 390, carbs_g: 50, protein_g: 20, fat_g: 12, sugars_g: 18, sat_fat_g: 6, salt_g: null } } };
    const item = fromOff(hit, 50);
    expect(item.per100).toMatchObject({ sugars_g: 18, sat_fat_g: 6 });
    expect(item.per100.salt_g).toBeUndefined();
  });
});

describe("Non l'ho mangiato", () => {
  const choc = { kcal: 598, carbs_g: 14, protein_g: 11, fat_g: 55 };
  const skipped = { foodId: null, name: "Cioccolato fondente 90%", grams: 0, unit: "g", by: "non-mangiato", skipped: true, per100: choc,
    replaces: { name: "Cioccolato fondente 90%", grams: 10, per100: choc } };

  it("toglie dal pasto proprio i valori dell'alimento del piano", () => {
    const m = mealMacros({ kcal: 700, carbs: 60, protein: 45, fat: 25 }, [skipped]);
    expect(m).toMatchObject({ kcal: 640, carbs: 59, protein: 44, fat: 20, changed: true });
  });

  it("si legge come «Non mangiato» nel riassunto, nelle parti e per il coach", () => {
    const group = { key: "g5", options: [{ key: "o1", components: [{ name: "Cioccolato fondente 90%", qty: 10, unit: "g" }] }] };
    expect(mealSummary({ groups: [group] }, { g5: { custom: skipped } })).toBe("Non mangiato: Cioccolato fondente 90%");
    const pesce = { key: "g2", options: [{ key: "o1", components: [{ name: "Pesce spada", qty: 200, unit: "g" }, { name: "Olive", qty: 30, unit: "g" }] }] };
    const olive = { ...skipped, name: "Olive", replaces: { name: "Olive", grams: 30, per100: choc }, optionKey: "o1", part: 1 };
    const opt = withParts(pesce, pesce.options[0], { "g2~1": { custom: olive } });
    expect(opt.components.map(c => c.name)).toEqual(["Pesce spada", "Non mangiato: Olive"]);
    expect(opt.components[1].qty).toBeNull();
    const v = mealVariations({ kind: "meal", status: "done", choices: { g5: { custom: skipped } } });
    expect(v[0].text).toBe("Non mangiato: Cioccolato fondente 90% 10 g");
  });
});
