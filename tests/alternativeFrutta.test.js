import { describe, expect, it } from "vitest";
import { matchFood, searchQueries } from "../src/lib/foodMatch.js";
import { pieceGrams, swapGrams, suggestionQueries, equivalentGrams } from "../src/lib/substitution.js";
import { judgeSwap, plausibleGrams, slotRole, anchorMacro } from "../src/lib/foodRules.js";
import { fruitBase } from "../src/lib/mealChecklist.js";

// Valori CREA per 100 g (dati pubblici delle tabelle, nessun dato di atleti).
const MIRTILLI = { kcal: 49, carbs_g: 10.1, protein_g: 0.9, fat_g: 0.2 };
const MELA = { kcal: 46, carbs_g: 10.7, protein_g: 0.4, fat_g: 0.1 };
const FETTE = { kcal: 387, carbs_g: 75, protein_g: 11.3, fat_g: 6 };
const FONDENTE = { kcal: 531, carbs_g: 49.7, protein_g: 6.6, fat_g: 33.6 };
const MANDORLE = { kcal: 628, carbs_g: 4.6, protein_g: 22, fat_g: 55.3 };

describe("alimenti del piano che restavano senza alternativa (Nave 11/12)", () => {
  it("frutti di bosco trova i mirtilli con un punteggio pieno", async () => {
    const catalog = [{ id: 1, name: "Mirtilli, freschi", status: "verified" }];
    const [r] = await matchFood("Frutti di bosco", async q => (q.startsWith("mirtilli") ? catalog : []));
    expect(r.best?.id).toBe(1);
    expect(r.candidates[0].score).toBeGreaterThan(0.6);
  });

  it("la frutta al singolare cerca la voce del CREA al plurale", () => {
    expect(searchQueries("Mela")[0]).toBe("mele fresche golden");
    expect(searchQueries("Uova")[0]).toBe("uova gallina intero");
    expect(searchQueries("Melanzane")[0]).toBe("melanzane");
  });

  it("le uova a pezzi diventano grammi solo per la sostituzione", () => {
    expect(pieceGrams({ name: "Uova", qty: 3, unit: "pezzo" })).toBe(150);
    expect(swapGrams({ name: "Uova", qty: 2, unit: "pezzo" })).toBe(100);
    expect(swapGrams({ name: "Mozzarella light", qty: 1, unit: "porzione" })).toBe(null);
    expect(swapGrams({ name: "Patate", qty: 400, unit: "g" })).toBe(400);
  });

  it("il cioccolato fondente si scambia sui grassi, anche a cena", () => {
    const role = slotRole({ groupTitle: "Dolce", name: "Cioccolato fondente 90%", per100: FONDENTE });
    expect(role).toBe("fat");
    const qs = suggestionQueries(FONDENTE, "", "Cioccolato fondente 90%", "Cena", role);
    expect(qs).toContain("mandorle dolci secche");
    expect(qs).not.toContain("marmellata");
    const eq = equivalentGrams(FONDENTE, 10, MANDORLE, anchorMacro(role));
    const j = judgeSwap({ original: FONDENTE, grams: 10, replacement: MANDORLE, newGrams: eq.grams, anchor: anchorMacro(role),
      ctx: { role, mealName: "Cena", originalName: "Cioccolato fondente 90%", candidateName: "Mandorle dolci, secche" } });
    expect(j.ok).toBe(true);
  });

  it("la marmellata resta un dolce sui carboidrati", () => {
    expect(slotRole({ groupTitle: "Dolce", name: "Marmellata", per100: { kcal: 227, carbs_g: 58.7, protein_g: 0.5, fat_g: 0 } })).toBe("sweet");
  });

  it("la frutta si cambia anche con un carboidrato a parità di carboidrati", () => {
    const qs = suggestionQueries(MELA, "", "Mela", "Spuntino pomeriggio", "fruit");
    expect(qs).toContain("fette biscottate");
    expect(qs).toContain("banane fresche");
    const eq = equivalentGrams(MELA, 150, FETTE, "carbs_g");
    expect(eq.grams).toBe(20);
    expect(plausibleGrams(150, eq.grams, "fruit")).toBe(true);
    const j = judgeSwap({ original: MELA, grams: 150, replacement: FETTE, newGrams: eq.grams, anchor: "carbs_g",
      ctx: { role: "fruit", mealName: "Spuntino pomeriggio", originalName: "Mela", candidateName: "Fette biscottate" } });
    expect(j.ok).toBe(true);
    // A cena le fette biscottate non passano: sono da colazione.
    const cena = judgeSwap({ original: MELA, grams: 150, replacement: FETTE, newGrams: eq.grams, anchor: "carbs_g",
      ctx: { role: "fruit", mealName: "Cena", originalName: "Mela", candidateName: "Fette biscottate" } });
    expect(cena.ok).toBe(false);
  });

  it("i frutti di bosco propongono anche altra frutta", () => {
    const qs = suggestionQueries(MIRTILLI, "", "Frutti di bosco", "Spuntino mattina", "fruit");
    expect(qs.slice(0, 3)).toEqual(["mirtilli freschi", "lamponi freschi", "fragole fresche"]);
    expect(qs).toContain("kiwi freschi");
  });

  it("la porzione di frutta diventa grammi dalla tabella del nutrizionista", () => {
    const group = { options: [{ key: "a", components: [{ name: "Frutta fresca", qty: 1, unit: "porzione" }] }] };
    const table = { entries: [{ name: "Albicocche", qty: 340, unit: "g" }, { name: "Mela", qty: 150, unit: "g" }] };
    expect(fruitBase(group, null, table)).toEqual({ name: "Mela", qty: 150, unit: "g" });
    expect(fruitBase(group, { items: [{ name: "Banana", grams: 100 }] }, table)).toEqual({ name: "Banana", qty: 100, unit: "g" });
    expect(fruitBase({ options: [{ components: [{ name: "Frutta fresca", qty: 2, unit: "porzione" }] }] }, null, null)).toEqual({ name: "Mela", qty: 300, unit: "g" });
  });
});
