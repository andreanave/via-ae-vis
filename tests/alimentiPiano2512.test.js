import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isSeasoning, planFoods } from "../src/lib/planFoods.js";
import { anyNutCream, nutCream, nutCreamsIn, pureNutCream } from "../src/lib/nutCreams.js";
import { toRows } from "../src/lib/itProducts.js";
import { hintText, placeHint } from "../src/lib/foodHints.js";
import { whereToUse } from "../src/lib/whereToUse.js";
import { groupTitle } from "../src/lib/mealChecklist.js";
import { slotRole } from "../src/lib/foodRules.js";
import { familyOf } from "../src/lib/substitution.js";

const c = (name, qty) => ({ name, qty, unit: "g" });
const group = (title, ...foods) => ({ title, options: foods.map(f => ({ components: [f] })) });
const content = { dayTypes: [{ key: "A", meals: [
  { key: "col", name: "Colazione", groups: [group("CARBOIDRATI", c("Fiocchi di avena", 60)), group("GRASSI", c("Crema di frutta secca 100%", 15))] },
  { key: "pra", name: "Pranzo", groups: [group("PROTEINE", c("Petto di pollo", 150)), group("CARBOIDRATI", c("Riso basmati", 90)), group("GRASSI", c("Olio extravergine di oliva", 10)), group("CONDIMENTI", c("Sale", 2))] },
  { key: "cen", name: "Cena", groups: [group("PROTEINE", c("Petto di pollo", 150)), group("GRASSI", c("Olio extravergine di oliva", 10))] },
] }] };

describe("Alimenti del piano in «Dove lo uso?» (Nave 25/12)", () => {
  it("divide per gruppo, unisce i pasti e lascia fuori il sale", () => {
    const g = planFoods(content);
    expect(g.map(x => x.label)).toEqual(["Proteine", "Carboidrati", "Grassi"]);
    expect(g[0].foods).toEqual([{ name: "Petto di pollo", query: "Petto di pollo", any: false, meals: ["Pranzo", "Cena"] }]);
    expect(g[2].foods.map(f => f.name)).toEqual(["Crema di frutta secca", "Olio extravergine di oliva"]);
    expect(JSON.stringify(g)).not.toMatch(/Sale/);
    expect(planFoods(null)).toEqual([]);
  });
  it("riconosce i condimenti senza togliere alimenti veri", () => {
    for (const n of ["Sale", "Sale iodato", "Pepe nero", "Spezie miste", "Acqua", "Caffè", "Tè verde", "Aceto di mele"]) expect(isSeasoning(n), n).toBe(true);
    for (const n of ["Salmone", "Peperoni", "Tempeh", "Tacchino", "Salsiccia", "Olio extravergine di oliva", "Tentacoli di polpo"]) expect(isSeasoning(n), n).toBe(false);
  });
});

describe("Crema di frutta secca = una qualunque (Nave 25/12)", () => {
  it("burro e crema sono la stessa cosa, le creme dolci no", () => {
    expect(nutCream("Burro di mandorla").kind).toBe("mandorle");
    expect(nutCream("Crema 100% arachidi").kind).toBe("arachidi");
    expect(nutCream("Burro d'arachidi").kind).toBe("arachidi");
    expect(anyNutCream("Crema di frutta secca 100%")).toBe(true);
    for (const n of ["Crema di nocciole e cacao", "Burro", "Mandorle", "Wafer con crema alla nocciola", "Crema di riso"]) expect(nutCream(n), n).toBeNull();
    expect(pureNutCream({ name: "Crema alle nocciole", fat_g: 31, carbs_g: 58 })).toBeNull();
    expect(familyOf("Burro di mandorla").key).toBe("creme-frutta-secca");
  });
  it("è un gruppo di grassi, non di frutta", () => {
    expect(groupTitle(content.dayTypes[0].meals[0].groups[1])).toBe("Grassi");
    expect(slotRole({ name: "Crema di frutta secca 100%" })).toBe("fat");
    expect(slotRole({ name: "Frutta fresca" })).toBe("fruit");
  });
  it("nell'elenco sul telefono ci sono tutti i tipi, mescolati", () => {
    const rows = toRows(JSON.parse(readFileSync("public/prodotti-it.json", "utf8")));
    const all = nutCreamsIn(rows);
    expect(new Set(all.map(f => nutCream(f.name).kind)).size).toBeGreaterThanOrEqual(4);
    expect(nutCreamsIn(rows, "mandorle").length).toBeGreaterThan(1);
    for (const f of nutCreamsIn(rows, "nocciole")) expect(f.carbs_g).toBeLessThanOrEqual(25);
  });
  it("una crema di mandorle è già l'alimento del piano, con gli stessi grammi", async () => {
    const food = { id: "x", name: "Burro di mandorle", kcal: 646, carbs_g: 5, protein_g: 27, fat_g: 56 };
    const hint = await placeHint({ food, content, reference: async () => null });
    expect(hintText(hint)).toBe("Colazione: è già nel tuo piano, 15 g");
    const rows = whereToUse({ food: { name: "Crema di nocciole e cacao", per100: { kcal: 537, carbs_g: 56, protein_g: 6, fat_g: 32 } }, content, refs: {} });
    expect(rows).toEqual([]);
  });
});
