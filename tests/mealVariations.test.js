import { describe, expect, it } from "vitest";
import { ESTIMATE_PREFIX, mealVariations, mealsToReport, offPlanNote, withEstimateNote } from "../src/lib/mealVariations.js";

const log = (choices, extra = {}) => ({ id: Math.random(), kind: "meal", day: "2026-12-09", item_name: "Colazione", status: "done", note: "", choices, ...extra });

describe("variazioni dell'alimentazione per il coach (Nave 10/12)", () => {
  it("un'alternativa già prevista dal piano, o il frutto scelto, non è una variazione", () => {
    expect(mealVariations(log({ g1: "o2" }))).toEqual([]);
    expect(mealVariations(log({ frutta: { text: "Mela 150 g" } }))).toEqual([]);
    expect(mealsToReport([log({ g1: "o2" }), log({})])).toEqual([]);
  });

  it("segnala saltati, fuori piano, pasti composti e dell'altro giorno", () => {
    expect(mealVariations(log({}, { status: "skipped" }))).toEqual([{ kind: "skipped", text: "Saltato" }]);
    expect(mealVariations(log({ g1: { custom: { name: "Skyr", grams: 170, replaces: { name: "Yogurt greco", grams: 150 } } } }))[0].text)
      .toBe("Fuori piano: Skyr 170 g al posto di Yogurt greco 150 g");
    expect(mealVariations(log({ "@composto": { items: [{ name: "Riso", grams: 80 }, { name: "Tonno", grams: 120 }] } }))[0].text)
      .toBe("Composto dall'atleta: Riso 80 g, Tonno 120 g");
    expect(mealVariations(log({ "@giorno": "B" }))[0].kind).toBe("other-day");
  });

  it("un pasto come da piano con una nota compare per la nota", () => {
    const shown = mealsToReport([log({ g1: "o2" }, { note: "poca fame" })]);
    expect(shown).toHaveLength(1);
    expect(shown[0].variations).toEqual([]);
  });
});

describe("stima del pasto extra come nota per il coach (Nave 20/12)", () => {
  const composed = { items: [{ name: "Piadina", grams: 250, per100: { kcal: 300 } }, { name: "Coca-Cola", grams: 0, total: { kcal: 140 } }],
    offPlan: { mode: "replace", via: "photo", aiUsed: true, confidence: "medium", planned: { kcal: 600 } } };

  it("al posto di un pasto: cosa, kcal e scostamento dal piano", () => {
    expect(offPlanNote(composed, { mealName: "Pranzo" }))
      .toBe("Stima del pasto: al posto di «Pranzo». Piadina 250 g, Coca-Cola ≈ 890 kcal (piano 600 kcal, +290 kcal) · stima con l'IA, attendibilità media");
  });

  it("in più: senza confronto col piano", () => {
    const n = offPlanNote({ ...composed, offPlan: { ...composed.offPlan, mode: "extra", planned: null } }, { extra: true });
    expect(n.startsWith(`${ESTIMATE_PREFIX} pasto extra, in più rispetto al piano.`)).toBe(true);
    expect(n).not.toContain("piano 600");
  });

  it("correggendo il pasto la riga di stima si sostituisce e la nota dell'atleta resta", () => {
    const first = withEstimateNote("poca fame", offPlanNote(composed, { mealName: "Pranzo" }));
    const again = withEstimateNote(first, "Stima del pasto: nuova");
    expect(again).toBe("poca fame\nStima del pasto: nuova");
    expect(withEstimateNote("", "")).toBe("");
  });
});
