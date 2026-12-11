import { describe, expect, it } from "vitest";
import { RECIPES } from "../src/lib/recipeBook/recipes.js";
import { FOODS, pieceHint } from "../src/lib/recipeBook/foods.js";
import { avoidedIn, baseMacros, categoriesFor, fitRecipe, mealTargetOf, searchRecipes, suggestFor } from "../src/lib/recipeBook/fit.js";
import { withinTolerance } from "../src/lib/mealRecalc.js";

const byKey = key => RECIPES.find(r => r.key === key);
const pranzo = { carbs_g: 70, protein_g: 40, fat_g: 15, kcal: 575 };
const colazione = { carbs_g: 50, protein_g: 30, fat_g: 10, kcal: 410 };

describe("ricettario fit", () => {
  it("ogni ricetta usa solo alimenti con i valori, ha passaggi e una categoria", () => {
    const keys = new Set();
    for (const r of RECIPES) {
      expect(keys.has(r.key)).toBe(false); keys.add(r.key);
      expect(r.steps.length).toBeGreaterThan(0);
      expect(["colazione", "spuntino", "primo", "secondo", "unico", "dolce"]).toContain(r.cat);
      for (const [name] of r.ing) expect(FOODS[name], `${r.key}: ${name}`).toBeTruthy();
      expect(new Set(r.ing.map(([n]) => n)).size).toBe(r.ing.length);
      expect(baseMacros(r).kcal).toBeGreaterThan(100);
    }
  });

  it("senza target la ricetta resta alla porzione base", () => {
    const fit = fitRecipe(byKey("cous-cous-pollo"), null);
    expect(fit.level).toBe(null);
    expect(fit.rows.find(r => r.name === "petto di pollo").grams).toBe(130);
  });

  it("ricalibra il cous cous col pollo sul pranzo, dentro la tolleranza, con grammi da cucina", () => {
    const fit = fitRecipe(byKey("cous-cous-pollo"), pranzo);
    expect(fit.level).toBe("ok");
    expect(withinTolerance(fit.diff)).toBe(true);
    for (const r of fit.rows.filter(x => !x.qb)) expect(r.grams < 20 ? Number.isInteger(r.grams) : r.grams % 5 === 0).toBe(true);
    expect(fit.rows.find(r => r.name === "spezie").qb).toBe(true);
  });

  it("la verdura non scende sotto la dose della ricetta e il piatto resta riconoscibile", () => {
    const fit = fitRecipe(byKey("toast-avocado-uovo"), { carbs_g: 30, protein_g: 20, fat_g: 10, kcal: 290 });
    const avocado = fit.rows.find(r => r.name === "avocado");
    expect(avocado.grams).toBeGreaterThan(0); // l'avocado fa il piatto: non sparisce
    const big = fitRecipe(byKey("branzino-cartoccio"), pranzo);
    expect(big.rows.find(r => r.name === "melanzane").grams).toBeGreaterThanOrEqual(120);
  });

  it("dichiara lo scostamento quando la ricetta non può centrare il pasto", () => {
    const fit = fitRecipe(byKey("riso-venere-feta"), { carbs_g: 60, protein_g: 50, fat_g: 10, kcal: 530 });
    expect(fit.level).toBe("warn");
    expect(fit.diff.protein_g).toBeLessThan(-3);
  });

  it("propone per il pasto solo le categorie adatte, dalla più vicina al target", () => {
    expect(categoriesFor("Colazione")).toEqual(["colazione", "dolce", "spuntino"]);
    expect(categoriesFor("Cena")).toEqual(["unico", "primo", "secondo"]);
    expect(categoriesFor("Pasto libero")).toBe(null);
    const list = suggestFor({ target: colazione, mealName: "Colazione", limit: 5 });
    expect(list).toHaveLength(5);
    for (const { recipe } of list) expect(["colazione", "dolce", "spuntino"]).toContain(recipe.cat);
    expect(list[0].fit.score).toBeLessThanOrEqual(list[4].fit.score);
  });

  it("esclude le ricette con alimenti da evitare (es. lattosio)", () => {
    const avoid = name => /yogurt|skyr|latte|ricotta|fiocchi di latte|parmigiano|feta|mozzarella/.test(name);
    expect(avoidedIn(byKey("overnight-oats-cacao"), avoid)).toEqual(["yogurt greco 0%"]);
    const list = suggestFor({ target: colazione, mealName: "Colazione", avoid, limit: 20 });
    expect(list.length).toBeGreaterThan(0);
    for (const { recipe } of list) expect(avoidedIn(recipe, avoid)).toEqual([]);
  });

  it("legge il target dai valori stampati del pasto e cerca per nome, ingrediente o cottura", () => {
    expect(mealTargetOf({ printed: { kcal: "575", carbs: "70", protein: "40", fat: "15" } })).toEqual(pranzo);
    expect(mealTargetOf({ printed: null })).toBe(null);
    expect(searchRecipes("friggitrice pollo").map(r => r.key)).toContain("crocchette-pollo");
    expect(searchRecipes("").length).toBe(RECIPES.length);
  });

  it("scrive i pezzi per gli alimenti che si contano", () => {
    expect(pieceHint("uova", 110)).toBe("2 uova");
    expect(pieceHint("uova", 80)).toBe("1,5 uova");
    expect(pieceHint("petto di pollo", 150)).toBe("");
  });

  it("ricalibra anche le ricette inserite a mano, con i valori del catalogo e alimenti ripetuti", () => {
    const pollo = { kcal: 100, carbs_g: 0, protein_g: 23.3, fat_g: 0.8 };
    const recipe = { title: "Pollo al curry", cat: "unico", steps: [], foods: [
      { name: "Pollo, petto", grams: 130, role: "protein", per100: pollo },
      { name: "Riso basmati", grams: 80, role: "carbs", per100: { kcal: 350, carbs_g: 78, protein_g: 8, fat_g: 0.6 } },
      { name: "Latte di cocco light", grams: 50, role: "fat", per100: { kcal: 70, carbs_g: 2, protein_g: 0.5, fat_g: 7 } },
      { name: "Pollo, petto", grams: 20, role: "protein", per100: pollo },
      { name: "curry, zenzero", grams: null },
    ] };
    recipe.ing = recipe.foods.map(f => [f.name, f.grams]);
    expect(baseMacros(recipe).protein_g).toBeCloseTo(23.3 * 1.5 + 6.4 + 0.25, 1);
    const fit = fitRecipe(recipe, { carbs_g: 90, protein_g: 45, fat_g: 18, kcal: 700 });
    expect(fit.rows).toHaveLength(5);
    expect(fit.rows[4].qb).toBe(true);
    expect(fit.rows[2].grams).toBeGreaterThan(50); // il latte di cocco light può salire: porta pochi grassi per grammo
    expect(fit.rows[0].grams).not.toBe(undefined);
    expect(fit.rows[3].grams).not.toBe(undefined);
  });
});
