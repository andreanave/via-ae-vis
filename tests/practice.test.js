// Regole di ogni studio e coach (Nave 21/12): senza niente di salvato l'app resta quella di sempre.
import { afterEach, describe, expect, it } from "vitest";
import { PRACTICE_BASE, excludedWord, practice, practiceDiff, resolvePractice, setPractice } from "../src/lib/practice.js";
import { APPROACHES, approachNames, blockMethod, guideMethods, METHODS, methodById, methodsIn } from "../src/lib/trainingMethods.js";
import { loadStep, progressionRule, rmBonus } from "../src/lib/progression.js";
import { LADDERS, ladderOf, warmupLadder } from "../src/lib/warmup.js";
import { fitsMeal, judgeSwap, tolerance } from "../src/lib/foodRules.js";
import { withinTolerance } from "../src/lib/mealRecalc.js";
import { RECIPES } from "../src/lib/recipeBook/recipes.js";
import { hiddenReason, visibleRecipes } from "../src/lib/recipeBook/limits.js";
import { BASE_EXERCISES } from "../src/lib/baseExercises.js";
import { EQUIPMENT, NO_GROUP, areaOf } from "../src/lib/exerciseCatalog.js";
import { brandTints, contrastRatio, readableAccent } from "../src/ui/theme.js";

afterEach(() => setPractice(null));

describe("base comune", () => {
  it("senza regole salvate valgono i numeri di oggi", () => {
    for (const raw of [null, undefined, {}, [], "x", { training: null, nutrition: 3 }]) expect(resolvePractice(raw)).toEqual(PRACTICE_BASE);
    expect([loadStep(12), loadStep(20), rmBonus()]).toEqual([1, 2.5, 5]);
    expect(tolerance()).toEqual({ carbs_g: 5, protein_g: 3, fat_g: 3, kcal: 40 });
    expect(approachNames()).toEqual(APPROACHES);
    expect(guideMethods()).toEqual(METHODS);
    for (const n of [1, 2, 3, 4, 5]) expect(ladderOf(n)).toBe(LADDERS[n]);
    expect(visibleRecipes(RECIPES)).toHaveLength(RECIPES.length);
  });
  it("si salvano solo le differenze, e lo studio sta sotto il coach", () => {
    const studio = { training: { rmBonus: 3, stepBig: 5 } };
    const parent = resolvePractice(studio);
    const mine = resolvePractice(parent, { training: { rmBonus: 4 } });
    expect(mine.training).toMatchObject({ rmBonus: 4, stepBig: 5 });
    expect(practiceDiff(mine, parent)).toEqual({ training: { rmBonus: 4 } });
    expect(practiceDiff(parent, parent)).toEqual({});
    expect(resolvePractice(parent, practiceDiff(mine, parent))).toEqual(mine);
  });
  it("valori sbagliati non rompono l'app: si ignorano o si portano nei limiti", () => {
    const r = resolvePractice({ training: { rmBonus: "abc", newSets: 99, restPresets: [], repMode: "boh", warmup: { 2: [[50, 8]] }, customMethods: [{ name: "senza id" }, null] }, nutrition: { tolCarbs: "", recipeMaxFat: "", excluded: ["ab", "tonno", 3] } });
    expect(r.training).toMatchObject({ rmBonus: 5, newSets: 10, repMode: "range", warmup: {}, customMethods: [], restPresets: PRACTICE_BASE.training.restPresets });
    expect(r.nutrition).toMatchObject({ tolCarbs: 5, recipeMaxFat: null, excluded: ["tonno"] });
  });
  it("una copia già pulita non fa ridisegnare niente", () => {
    const before = practice(); setPractice({}); expect(practice()).toBe(before);
  });
});

describe("allenamento di un altro coach", () => {
  const own = { id: "x-onda", name: "Onda 5-3-1", text: "Tre settimane a onda.", rule: "none" };
  it("metodiche sue, spente e riscritte", () => {
    setPractice({ training: { customMethods: [own, { ...own, id: "x-tec", name: "Tecnica lenta", rule: "each" }], hiddenMethods: ["Serie target", "Superserie"], methodTexts: { "carico-fisso": "Come lo faccio io." } } });
    expect(approachNames()).toContain("Onda 5-3-1");
    expect(approachNames()).not.toContain("Serie target");
    expect(guideMethods().map(m => m.id)).toEqual(expect.arrayContaining(["x-onda", "carico-fisso"]));
    expect(guideMethods().map(m => m.id)).not.toContain("serie-target");
    expect(methodById("carico-fisso").text).toBe("Come lo faccio io.");
    expect(methodsIn("Onda 5-3-1")).toEqual(["x-onda"]);
    expect(progressionRule({ load: "Tecnica lenta" })).toBe("each");
    // Una metodica spenta, se è già in una scheda, si riconosce ancora.
    expect(blockMethod([{ load: "Superserie" }])).toBe("superserie");
    expect(methodById("serie-target")).toBeTruthy();
  });
  it("tornando alla base spariscono", () => {
    setPractice({ training: { customMethods: [own] } }); expect(methodsIn("Onda 5-3-1")).toEqual(["x-onda"]);
    setPractice(null); expect(methodsIn("Onda 5-3-1")).toEqual([]);
  });
  it("carichi e riscaldamento con i suoi numeri, spiegazioni comprese", () => {
    setPractice({ training: { stepFrom: 40, stepSmall: 2, stepBig: 5, rmBonus: 3, warmup: { 2: [[50, 10], [75, 3]] } } });
    expect([loadStep(30), loadStep(40)]).toEqual([2, 5]);
    expect(warmupLadder(100, 2).map(s => [s.load, s.reps])).toEqual([[50, 10], [75, 3]]);
    expect(warmupLadder(100, 1).map(s => s.load)).toEqual([70]);
    expect(methodById("serie-target").text).toContain("3 ripetizioni in più");
    expect(methodById("riscaldamento").text).toContain("2 serie: 50% × 10 + 75% × 3");
    expect(methodById("riscaldamento").text).toMatch(/45-90 secondi\.$/);
  });
});

describe("alimentazione di un altro coach", () => {
  it("tolleranze sue; 0 = non si controlla", () => {
    setPractice({ nutrition: { tolCarbs: 10, tolFat: 0 } });
    expect(withinTolerance({ carbs_g: 9, protein_g: 0, fat_g: 60, kcal: 0 })).toBe(true);
    expect(withinTolerance({ carbs_g: 11, protein_g: 0, fat_g: 0, kcal: 0 })).toBe(false);
  });
  it("momento del pasto spento e alimenti esclusi", () => {
    expect(fitsMeal("Tonno al naturale", "Colazione", "Yogurt greco")).toBe(false);
    setPractice({ nutrition: { mealRule: false, excluded: ["tonno"] } });
    expect(fitsMeal("Tonno al naturale", "Colazione", "Yogurt greco")).toBe(true);
    expect(excludedWord("Tonno al naturale")).toBe("tonno");
    expect(excludedWord("Cotonno")).toBe(null);
    const p = { carbs_g: 0, protein_g: 25, fat_g: 1, kcal: 110 };
    expect(judgeSwap({ original: p, grams: 100, replacement: p, newGrams: 100, anchor: "protein_g", ctx: { role: "protein", candidateName: "Tonno al naturale", mealName: "Pranzo", originalName: "Pollo" } }).ok).toBe(false);
  });
  it("ricette di base limitate, quelle del coach restano", () => {
    const own = { ...RECIPES[0], key: "mia", row: { id: "1" } };
    const seen = nutrition => { setPractice({ nutrition }); return visibleRecipes([own, ...RECIPES]); };
    expect(seen({ baseRecipes: false })).toEqual([own]);
    expect(seen({ hiddenRecipes: [RECIPES[1].key] })).toHaveLength(RECIPES.length);
    const lean = seen({ recipeMaxFat: 10 });
    expect(lean.length).toBeGreaterThan(1); expect(lean.length).toBeLessThan(RECIPES.length);
    const high = seen({ recipeMinProtein: 30 });
    expect(high.length).toBeGreaterThan(1); expect(high.length).toBeLessThan(RECIPES.length);
    setPractice({ nutrition: { excluded: ["uova"] } });
    expect(RECIPES.some(r => hiddenReason(r) === "contiene uova")).toBe(true);
    setPractice({ nutrition: { recipesFitOnly: true } });
    expect(hiddenReason(RECIPES[0], { target: { carbs_g: 1, protein_g: 1, fat_g: 1, kcal: 2000 } })).toBe("non centra il pasto");
    expect(hiddenReason(RECIPES[0])).toBe(null);
  });
});

describe("partenza di un coach nuovo", () => {
  it("gli esercizi comuni hanno gruppo e attrezzo del catalogo, senza doppioni", () => {
    expect(new Set(BASE_EXERCISES.map(e => e.name)).size).toBe(BASE_EXERCISES.length);
    for (const e of BASE_EXERCISES) { expect(areaOf(e.muscle_group)).not.toBe(NO_GROUP); expect(EQUIPMENT).toContain(e.equipment); }
  });
  it("con il colore di oggi non cambia nessuna tinta; gli altri si leggono sempre", () => {
    expect(brandTints("#1C3D32")).toEqual({}); expect(brandTints(null)).toEqual({});
    expect(readableAccent("#1C3D32")).toBe("#1c3d32");
    for (const c of ["#ffe600", "#ff5a1f", "#000000", "#ffffff", "#2f6690"]) {
      const t = brandTints(c);
      expect(contrastRatio(readableAccent(c), "#f8f7f4")).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t["--brand-deep"], "#eef1ec")).toBeGreaterThanOrEqual(7.9);
      expect(contrastRatio(t["--brand-soft"], "#1c1c1b")).toBeGreaterThanOrEqual(8.9);
    }
  });
});
