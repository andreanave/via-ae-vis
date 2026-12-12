// Giro del 12/12 (Nave): latte che non sostituisce le patate, meal prep dalle abitudini e più varietà,
// ricette per più pasti e filtri, cuore della ricetta che resta in proporzione.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drinkSwapOk, isDrink, judgeSwap } from "../src/lib/foodRules.js";
import { whereToUse } from "../src/lib/whereToUse.js";
import { parseFiberPlan } from "../src/lib/fiber/parseFiber.js";
import { defaultSelection, habitPicks, mealSlots, selectedPortions, slotChoice, splitPlan, varietySplit } from "../src/lib/kitchen/selection.js";
import { RECIPES } from "../src/lib/recipeBook/recipes.js";
import { fitRecipe, fitsMealKind, mealKind, recipeMeals, suggestFor, titleCore } from "../src/lib/recipeBook/fit.js";
import { filterRecipes, sourceOf, sourceOptions, toApprove } from "../src/lib/recipeBook/filters.js";

describe("bevande al posto dei cibi solidi", () => {
  it("il latte non prende il posto delle patate; lo yogurt sì", () => {
    expect(isDrink("Latte parzialmente scremato")).toBe(true);
    expect(isDrink("Fiocchi di latte")).toBe(false);
    expect(drinkSwapOk("Latte parzialmente scremato", "Patate")).toBe(false);
    expect(drinkSwapOk("Latte parzialmente scremato", "Yogurt greco 0%")).toBe(true);
    expect(drinkSwapOk("Bevanda di soia", "Latte intero")).toBe(true);
    expect(drinkSwapOk("Riso basmati", "Patate")).toBe(true);
    expect(drinkSwapOk("Parzialmente scremato Granarolo", "Patate", true)).toBe(false); // etichetta per 100 ml
  });
  it("judgeSwap lo scarta con il motivo", () => {
    const latte = { kcal: 34, carbs_g: 5, protein_g: 3.4, fat_g: 0.1 };
    const patate = { kcal: 77, carbs_g: 17, protein_g: 2, fat_g: 0.1 };
    const j = judgeSwap({ original: patate, grams: 200, replacement: latte, newGrams: 600, anchor: "carbs_g",
      ctx: { role: "carbs", mealName: "Cena", originalName: "Patate", candidateName: "Latte parzialmente scremato" } });
    expect(j.ok).toBe(false);
    expect(j.reason).toMatch(/bevanda/);
  });
  it("Dove lo uso: il latte scansionato non va a cena al posto delle patate", () => {
    const opt = (key, name, qty) => ({ key, components: [{ name, qty, unit: "g" }] });
    const content = { dayTypes: [{ key: "A", meals: [
      { key: "cen", name: "Cena", groups: [{ key: "k1", options: [opt("a", "Patate", 200)] }] },
      { key: "col", name: "Colazione", groups: [{ key: "c1", options: [opt("a", "Yogurt bianco magro", 150)] }] },
    ] }] };
    const refs = { Patate: { kcal: 77, carbs_g: 17, protein_g: 2, fat_g: 0.1 }, "Yogurt bianco magro": { kcal: 41, carbs_g: 5.5, protein_g: 3.5, fat_g: 0.4 } };
    const food = { name: "Latte parzialmente scremato", per100: { kcal: 46, carbs_g: 5, protein_g: 3.4, fat_g: 0.1 } };
    const rows = whereToUse({ food, content, refs });
    expect(rows.some(r => r.mealName === "Cena")).toBe(false);
  });
});

describe("meal prep e spesa: niente più «prima riga della dieta»", () => {
  const content = parseFiberPlan(readFileSync("tests/fixtures/fiber-finto.txt", "utf8"), { fileName: "3-Prova-Alimentazione-da-2-Marzo-27.pdf" });
  const slots = mealSlots(content, "2027-03-01", 7);
  const slot = slots.find(s => s.meal.groups.some(g => g.options.length >= 2));
  const group = slot.meal.groups.find(g => g.options.length >= 2);
  const second = group.options[1];

  it("parte da quello che l'atleta sceglie di solito nel diario", () => {
    const habits = new Map([[group.key, second.key]]);
    expect(habitPicks(slot, habits)).toEqual({ [group.key]: second.key });
    const sel = defaultSelection(slots, null, habits);
    expect(slotChoice(group, sel[slot.key]).option.key).toBe(second.key);
    expect(habitPicks(slot, new Map([[group.key, { custom: { foodId: "x" } }]]))).toEqual({});
  });
  it("le opzioni da evitare non diventano l'abitudine", () => {
    const avoid = name => second.components.some(c => c.name === name);
    expect(habitPicks(slot, new Map([[group.key, second.key]]), avoid)).toEqual({});
  });
  it("più varietà: le porzioni si alternano tra le alternative", () => {
    const sel = defaultSelection(slots);
    const choice = { ...sel[slot.key], count: slot.days.length };
    const split = varietySplit(slot, choice);
    const plan = splitPlan(group, { ...choice, split }, choice.count);
    expect(plan.length).toBe(Math.min(group.options.length, choice.count));
    const portions = selectedPortions(slots, { ...sel, [slot.key]: { ...choice, split } });
    expect(portions.length).toBeGreaterThan(0);
  });
});

describe("ricette per più pasti", () => {
  const byKey = k => RECIPES.find(r => r.key === k);
  it("i pancake vanno a colazione e come spuntino", () => {
    expect(recipeMeals(byKey("pancake-avena-albumi"))).toEqual(["colazione", "spuntino"]);
    expect(recipeMeals(byKey("cous-cous-pollo"))).toEqual(["pranzo", "cena"]);
    expect(mealKind("Spuntino pomeriggio")).toBe("spuntino");
    expect(fitsMealKind(byKey("pancake-avena-albumi"), "Spuntino")).toBe(true);
    const snack = suggestFor({ target: { carbs_g: 30, protein_g: 20, fat_g: 6, kcal: 250 }, mealName: "Spuntino", limit: 80 });
    expect(snack.map(x => x.recipe.key)).toContain("pancake-avena-albumi");
  });
});

describe("cuore della ricetta", () => {
  const carbonara = {
    key: "db:carbonara", title: "Carbonara", cat: "primo", steps: ["..."], tags: [],
    foods: [
      { name: "Spaghetti", grams: 100, role: "carbs", per100: { kcal: 359, carbs_g: 72, protein_g: 12, fat_g: 1.5 }, core: true },
      { name: "Uova", grams: 100, role: "protein", per100: { kcal: 128, carbs_g: 0.5, protein_g: 12.4, fat_g: 8.7 }, core: true },
      { name: "Guanciale", grams: 40, role: "fat", per100: { kcal: 655, carbs_g: 0, protein_g: 6.5, fat_g: 69 }, core: true },
      { name: "Pecorino", grams: 20, role: "fat", per100: { kcal: 392, carbs_g: 0.2, protein_g: 26, fat_g: 32 }, core: true },
    ],
  };
  carbonara.ing = carbonara.foods.map(f => [f.name, f.grams]);
  it("uova, guanciale, pecorino e pasta restano in proporzione anche se il pasto ha pochi grassi", () => {
    const fit = fitRecipe(carbonara, { carbs_g: 70, protein_g: 35, fat_g: 15, kcal: 560 });
    const g = Object.fromEntries(fit.rows.map(r => [r.name, r.grams]));
    expect(g.Uova / g.Spaghetti).toBeCloseTo(1, 1);
    expect(g.Guanciale / g.Spaghetti).toBeCloseTo(0.4, 1);
    expect(fit.core).toEqual(["Spaghetti", "Uova", "Guanciale", "Pecorino"]);
    expect(fit.level).toBe("warn"); // per restare carbonara non centra un pasto magro: lo dice
  });
  it("senza cuore si ricalibra libera e dice cosa è cambiato", () => {
    const free = { ...carbonara, foods: carbonara.foods.map(f => ({ ...f, core: false })) };
    const fit = fitRecipe(free, { carbs_g: 70, protein_g: 35, fat_g: 15, kcal: 560 });
    expect(fit.changed.length).toBeGreaterThan(0);
  });
  it("negli impasti del ricettario avena e albumi restano in proporzione", () => {
    const fit = fitRecipe(RECIPES.find(r => r.key === "pancake-avena-albumi"), { carbs_g: 50, protein_g: 30, fat_g: 10, kcal: 410 });
    const g = Object.fromEntries(fit.rows.map(r => [r.name, r.grams]));
    expect(g["albume d'uovo"] / g["farina d'avena"]).toBeCloseTo(3, 0);
  });
  it("l'editor propone come cuore gli ingredienti del titolo", () => {
    expect(titleCore("Pollo al curry con riso", "Riso basmati")).toBe(true);
    expect(titleCore("Pollo al curry con riso", "Olio extravergine")).toBe(false);
  });
});

describe("filtri delle ricette", () => {
  const row = (id, author, extra = {}) => ({ key: `db:${id}`, id, title: id, cat: "colazione", ing: [], collectionId: extra.collection || null, meals: extra.meals || [],
    row: { author_id: author, professional_id: "coach", author_name: author === "coach" ? "Rugge" : author === "nave" ? "Nave" : "Toty", shared: extra.shared ?? true, proposed: extra.proposed || false } });
  const list = [{ key: "fit", title: "Porridge", cat: "colazione", ing: [] }, row("a", "coach", { collection: "pre" }), row("b", "nave", { proposed: true, shared: false, meals: ["spuntino"] }), row("c", "toty")];
  it("da chi: ricettario, coach, io, ogni atleta che ne ha scritte", () => {
    expect(sourceOf(list[0], "nave")).toBe("fit");
    expect(sourceOf(list[1], "nave")).toBe("coach");
    expect(sourceOf(list[2], "nave")).toBe("mie");
    const opts = sourceOptions(list, "coach", true);
    const people = opts.find(o => o.children).children.map(o => o.label);
    expect(people).toEqual(["Nave", "Toty"]);
  });
  it("pasto, raccolta e da approvare", () => {
    expect(filterRecipes(list, { meal: "spuntino" }).map(r => r.title)).toEqual(["b"]);
    expect(filterRecipes(list, { collection: "pre" }).map(r => r.title)).toEqual(["a"]);
    expect(toApprove(list).map(r => r.title)).toEqual(["b"]);
    expect(filterRecipes(list, { source: "atleta:toty" }, "coach").map(r => r.title)).toEqual(["c"]);
  });
});
