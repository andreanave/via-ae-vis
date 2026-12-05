// Idee di ricetta dagli alimenti del pasto: niente ingredienti che cambiano i macro, porzioni che scalano tutto.
import { describe, expect, it } from "vitest";
import { foodRole, recipeIdeas, scaleMacros, scaleQty } from "../src/lib/recipes.js";

describe("ricette del pasto", () => {
  it("riconosce il ruolo degli alimenti", () => {
    expect(foodRole("Riso basmati")).toBe("rice");
    expect(foodRole("Petto di pollo")).toBe("meat");
    expect(foodRole("Fiocchi d'avena")).toBe("oats");
    expect(foodRole("Yogurt bianco magro")).toBe("dairy");
    expect(foodRole("Olio di oliva extra-vergine")).toBe("fat");
    expect(foodRole("Sale")).toBe("other");
  });
  it("propone cotture che usano gli alimenti del pasto", () => {
    const ideas = recipeIdeas([{ name: "Riso basmati", qty: 90, unit: "g" }, { name: "Petto di pollo", qty: 140, unit: "g" }, { name: "Zucchine", qty: 200, unit: "g" }]);
    expect(ideas.map(r => r.key)).toContain("bowl");
    expect(ideas.length).toBeLessThanOrEqual(4);
    expect(ideas[0].ingredients).toHaveLength(3);
  });
  it("per la colazione con avena e yogurt niente piatti da pranzo", () => {
    const keys = recipeIdeas([{ name: "Fiocchi d'avena", qty: 60, unit: "g" }, { name: "Yogurt bianco magro", qty: 200, unit: "g" }]).map(r => r.key);
    expect(keys).toContain("overnight");
    expect(keys).not.toContain("bowl");
  });
  it("le porzioni moltiplicano grammi e valori", () => {
    expect(scaleQty(90, 3)).toBe(270);
    expect(scaleQty(null, 3)).toBe(null);
    expect(scaleMacros({ kcal: 663, carbs: 80, protein: 40, fat: 20 }, 2)).toEqual({ kcal: 1326, carbs: 160, protein: 80, fat: 40 });
  });
});
