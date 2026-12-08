import { describe, expect, it } from "vitest";
import { namesToCheck, whereToUse } from "../src/lib/whereToUse.js";

const opt = (key, name, qty, unit = "g") => ({ key, components: [{ name, qty, unit }] });
const content = {
  dayTypes: ["A", "B"].map(key => ({
    key,
    meals: [
      { key: "col", name: "Colazione", groups: [
        { key: "c1", options: [opt("a", "Yogurt greco 0%", 170)] },
        { key: "c2", options: [opt("a", "Fiocchi d'avena", 50)] },
      ] },
      { key: "pra", name: "Pranzo", groups: [
        { key: "p1", options: [opt("a", "Riso basmati", 80), opt("b", "Pasta di semola", 80)] },
        { key: "p2", options: [opt("a", "Petto di pollo", 150)] },
        { key: "p3", options: [opt("a", "Verdura", 200)] },
      ] },
      { key: "cen", name: "Cena", groups: [
        { key: "s1", options: [opt("a", "Merluzzo", 200)] },
        { key: "s2", options: [opt("a", "Pane integrale", 60)] },
      ] },
    ],
  })),
};
const refs = {
  "Yogurt greco 0%": { kcal: 54, carbs_g: 3.8, protein_g: 10, fat_g: 0.2 },
  "Fiocchi d'avena": { kcal: 372, carbs_g: 60, protein_g: 13, fat_g: 7 },
  "Riso basmati": { kcal: 350, carbs_g: 78, protein_g: 8, fat_g: 0.6 },
  "Pasta di semola": { kcal: 353, carbs_g: 72, protein_g: 12, fat_g: 1.5 },
  "Petto di pollo": { kcal: 100, carbs_g: 0, protein_g: 23, fat_g: 1 },
  "Merluzzo": { kcal: 71, carbs_g: 0, protein_g: 17, fat_g: 0.3 },
  "Pane integrale": { kcal: 240, carbs_g: 45, protein_g: 9, fat_g: 2 },
};

describe("dove uso un alimento", () => {
  it("il tacchino va a pranzo e a cena al posto della proteina, non a colazione", () => {
    const food = { name: "Fesa di tacchino", per100: { kcal: 107, carbs_g: 0, protein_g: 24, fat_g: 1.2 } };
    const rows = whereToUse({ food, content, refs });
    expect(rows.map(r => r.mealName)).toEqual(["Pranzo", "Cena"]);
    expect(rows[0]).toMatchObject({ replaces: "Petto di pollo", planGrams: 150, grams: 145, days: ["A", "B"] });
    expect(rows[1]).toMatchObject({ replaces: "Merluzzo", grams: 140 });
  });

  it("il riso integrale sostituisce i carboidrati del pranzo con la grammatura sui carboidrati", () => {
    const food = { name: "Riso integrale", per100: { kcal: 337, carbs_g: 72, protein_g: 7.5, fat_g: 1.9 } };
    const rows = whereToUse({ food, content, refs });
    const pranzo = rows.find(r => r.mealName === "Pranzo");
    expect(pranzo.by).toBe("carbs_g");
    expect(pranzo.grams).toBeGreaterThan(80);
    expect(rows.some(r => r.mealName === "Colazione")).toBe(false);
  });

  it("la verdura entra fra la verdura libera del piano", () => {
    const food = { name: "Zucchine", per100: { kcal: 17, carbs_g: 1.4, protein_g: 1.3, fat_g: 0.1 } };
    const rows = whereToUse({ food, content, refs });
    expect(rows).toEqual([expect.objectContaining({ free: true, mealName: "Pranzo", groupLabel: "Verdura" })]);
  });

  it("chiede i valori solo degli alimenti dove può avere senso", () => {
    const food = { name: "Fesa di tacchino", per100: { kcal: 107, carbs_g: 0, protein_g: 24, fat_g: 1.2 } };
    expect(namesToCheck(content, food).sort()).toEqual(["Merluzzo", "Petto di pollo"]);
  });
});
