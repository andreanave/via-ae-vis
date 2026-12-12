import { describe, expect, it } from "vitest";
import { equalKcalGrams, equivalentGrams, mainMacro, mealMacros, roundGrams, stepGrams, macroDistance, suggestionQueries, swapKcalDelta } from "../src/lib/substitution.js";

const pasta = { kcal: 353, carbs_g: 79.1, protein_g: 10.9, fat_g: 1.4 };
const pane = { kcal: 289, carbs_g: 67, protein_g: 8.1, fat_g: 0.5 };
const pollo = { kcal: 100, carbs_g: 0, protein_g: 23.3, fat_g: 0.8 };
const merluzzo = { kcal: 71, carbs_g: 0, protein_g: 17, fat_g: 0.3 };
const olio = { kcal: 899, carbs_g: 0, protein_g: 0, fat_g: 99.9 };
const zucchine = { kcal: 11, carbs_g: 1.4, protein_g: 1.3, fat_g: 0.1 };

describe("sostituzioni", () => {
  it("riconosce il macronutriente principale", () => {
    expect(mainMacro(pasta)).toBe("carbs_g");
    expect(mainMacro(pollo)).toBe("protein_g");
    expect(mainMacro(olio)).toBe("fat_g");
    expect(mainMacro(zucchine)).toBe("weight");
  });
  it("pasta 80 g diventa pane con gli stessi carboidrati", () => {
    // 80 g × 79,1 / 67 = 94,4 → 95 g
    expect(equivalentGrams(pasta, 80, pane)).toEqual({ grams: 95, by: "carbs_g" });
  });
  it("pollo 150 g diventa merluzzo con le stesse proteine", () => {
    // 150 × 23,3 / 17 = 205,6 → 205 g
    expect(equivalentGrams(pollo, 150, merluzzo)).toEqual({ grams: 205, by: "protein_g" });
  });
  it("le verdure si scambiano a peso", () => {
    expect(equivalentGrams(zucchine, 200, { kcal: 23, carbs_g: 3, protein_g: 2.9, fat_g: 0.4 })).toEqual({ grams: 200, by: "weight" });
  });
  it("non propone scambi senza il macronutriente", () => {
    expect(equivalentGrams(pasta, 80, pollo)).toBeNull();
  });
  it("arrotonda come in cucina", () => {
    expect(roundGrams(7.4)).toBe(7);
    expect(roundGrams(94.4)).toBe(95);
    expect(roundGrams(0.2)).toBe(1);
  });
  it("ricalcola i macro del pasto", () => {
    const printed = { kcal: 600, carbs: 80, protein: 40, fat: 15 };
    const swap = { replaces: { per100: pasta, grams: 80 }, per100: pane, grams: 95 };
    const m = mealMacros(printed, [swap]);
    // carbo: 63,3 → 63,65 (+0,4); kcal: 282,4 → 274,6 (−7,9); prot: 8,7 → 7,7 (−1); grassi: 1,1 → 0,5
    expect(m).toEqual({ kcal: 592, carbs: 80, protein: 39, fat: 14, changed: true });
    expect(mealMacros(printed, [])).toEqual({ ...printed, changed: false });
  });
  it("propone alimenti del gruppo giusto", () => {
    expect(suggestionQueries(pasta)).toContain("pane integrale");
    expect(suggestionQueries(pollo)).toContain("merluzzo");
    expect(suggestionQueries({ kcal: 52, carbs_g: 12 }, "Frutta")).toContain("banane fresche");
  });
  it("pareggia le calorie e aggiusta i grammi a passi da cucina", () => {
    // 80 g di pasta = 282 kcal → pane 289 kcal/100 g → 97,7 g → 100 g
    expect(equalKcalGrams(pane, 353 * 0.8)).toBe(100);
    expect(equalKcalGrams({ kcal: 0 }, 200)).toBeNull();
    expect(stepGrams(95, 1)).toBe(100);
    expect(stepGrams(95, -1)).toBe(90);
    expect(stepGrams(20, -1)).toBe(19);
    expect(stepGrams(19, 1)).toBe(20);
    expect(stepGrams(1, -1)).toBe(1);
  });
  it("calcola le calorie in più di una sostituzione", () => {
    const sw = { name: "Pane", grams: 95, per100: pane, replaces: { name: "Pasta", grams: 80, per100: pasta } };
    // 95 × 2,89 − 80 × 3,53 = 274,6 − 282,4 = −7,9
    expect(swapKcalDelta(sw)).toBe(-8);
  });
});

describe("alternative sensate: stessa famiglia e stesso pasto (prove iPhone 5/12 sera)", () => {
  it("cornflakes: cereali da colazione, niente polenta o patate", () => {
    const q = suggestionQueries({ carbs_g: 84, protein_g: 7, fat_g: 1 }, "", "Corn flakes", "Colazione");
    expect(q).toContain("fiocchi di avena");
    expect(q).toContain("farina di avena");
    expect(q).not.toContain("polenta");
    expect(q).not.toContain("patate");
  });
  it("crema di frutta secca: frutta secca o altre creme, niente carne", () => {
    const q = suggestionQueries({ carbs_g: 10, protein_g: 25, fat_g: 50 }, "", "Crema di mandorle", "Spuntino");
    expect(q).toEqual(expect.arrayContaining(["mandorle", "burro di arachidi"]));
    expect(q.join(" ")).not.toMatch(/salsiccia|pollo/);
  });
  it("pollo: altre carni bianche", () => {
    expect(suggestionQueries({ protein_g: 23, fat_g: 1 }, "", "Petto di pollo", "Pranzo")).toContain("fesa di tacchino");
  });
  it("carboidrato sconosciuto a colazione: cereali, non pasta", () => {
    expect(suggestionQueries({ carbs_g: 70, protein_g: 10, fat_g: 3 }, "", "Pancake mix", "Colazione")).toContain("fiocchi di avena");
  });
  it("le alternative più simili per macro vengono prima", () => {
    const avena = { carbs_g: 60, protein_g: 13, fat_g: 7 };
    expect(macroDistance(avena, { carbs_g: 58, protein_g: 14, fat_g: 8 })).toBeLessThan(macroDistance(avena, { carbs_g: 2, protein_g: 20, fat_g: 20 }));
  });
});
