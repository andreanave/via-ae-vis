import { describe, expect, it } from "vitest";
import { amountOf, composeMeal, cost, recalibrate, solve, withinTolerance } from "../src/lib/mealRecalc.js";

// Valori per 100 g, ricavati dagli esempi di Nave del 7/12 (etichette e tabelle).
const pane = { carbs_g: 52.25, protein_g: 8.75, fat_g: 1.5, kcal: 253.75 }; // pane a lievito madre: 80 g = 41,8 C · 7 P · 1,2 G · 203 kcal
const fette = { carbs_g: 68.06, protein_g: 11.94, fat_g: 6.45, kcal: 388.7 }; // fette biscottate ai cereali (etichetta)
const cremaMandorle = { carbs_g: 4.6, protein_g: 22, fat_g: 55.3, kcal: 603 };
const marmellata = { carbs_g: 59, protein_g: 0.5, fat_g: 0, kcal: 222 };
const yogurt = { carbs_g: 4, protein_g: 10, fat_g: 0, kcal: 57 };
const pinsa = { carbs_g: 44, protein_g: 9.4, fat_g: 4.8, kcal: 263 }; // etichetta della pinsa da 230 g
const tartare = { carbs_g: 0, protein_g: 21, fat_g: 5, kcal: 129 };
const ricotta = { carbs_g: 3.5, protein_g: 8.8, fat_g: 10.9, kcal: 146 };
const zucchine = { carbs_g: 1.4, protein_g: 1.3, fat_g: 0.1, kcal: 11 };
const olio = { carbs_g: 0, protein_g: 0, fat_g: 99.9, kcal: 899 };

const deltaOf = (a, ga, b, gb) => {
  const x = amountOf(a, ga), y = amountOf(b, gb);
  return Object.fromEntries(Object.keys(x).map(k => [k, y[k] - x[k]]));
};

describe("ricalibrazione del pasto dopo una sostituzione", () => {
  const colazioneOff = [
    { key: "dolce", name: "Marmellata", grams: 40, per100: marmellata, role: "sweet" },
    { key: "proteine", name: "Yogurt greco 0%", grams: 150, per100: yogurt, role: "protein" },
    { key: "grassi", name: "Crema di mandorle 100%", grams: 20, per100: cremaMandorle, role: "fat" },
  ];

  it("pane 80 g → fette biscottate 62 g: la crema di mandorle scende a 15 g, il resto non si tocca", () => {
    const delta = deltaOf(pane, 80, fette, 62);
    expect(delta.fat_g).toBeCloseTo(2.8, 1);
    const r = recalibrate(delta, colazioneOff);
    expect(r).not.toBeNull();
    expect(r.changes).toEqual([{ key: "grassi", name: "Crema di mandorle 100%", from: 20, to: 15 }]);
    expect(Math.abs(r.after.fat_g)).toBeLessThan(0.5);
    expect(Math.abs(r.after.kcal)).toBeLessThan(15);
    expect(r.level).toBe("ok");
  });

  it("niente proposta se la sostituzione è già pari", () => {
    expect(recalibrate({ carbs_g: 1, protein_g: 0.5, fat_g: 0.4, kcal: 8 }, colazioneOff)).toBeNull();
  });

  it("niente proposta se non c'è un ingrediente del ruolo giusto", () => {
    const delta = deltaOf(pane, 80, fette, 62);
    expect(recalibrate(delta, colazioneOff.filter(c => c.role !== "fat"))).toBeNull();
  });

  it("i carboidrati in più si tolgono dal dolce prima che dal resto", () => {
    const r = recalibrate({ carbs_g: 12, protein_g: 0, fat_g: 0, kcal: 48 }, colazioneOff);
    expect(r.changes[0].key).toBe("dolce");
    expect(r.changes[0].to).toBeLessThan(40);
  });

  it("le fonti principali non si stravolgono: al massimo il 40%", () => {
    const r = recalibrate({ carbs_g: 0, protein_g: 40, fat_g: 0, kcal: 160 }, colazioneOff);
    if (r) for (const ch of r.changes.filter(c => c.key === "proteine")) expect(ch.to).toBeGreaterThanOrEqual(90);
  });
});

describe("pasto costruito sul target del piano", () => {
  const target = { carbs_g: 107, protein_g: 47, fat_g: 40, kcal: 975 }; // pranzo OFF di Nave

  it("pinsa intera, tartare, ricotta, zucchine e olio: grammature dentro la tolleranza", () => {
    const r = composeMeal([
      { name: "Pinsa", per100: pinsa, role: "carbs", grams: 230, fixed: true },
      { name: "Tartare di manzo magro", per100: tartare, role: "protein" },
      { name: "Ricotta vaccina", per100: ricotta, role: "protein", bounds: [20, 100] },
      { name: "Zucchine", per100: zucchine, role: "veg", grams: 250 },
      { name: "Olio EVO", per100: olio, role: "fat" },
    ], target);
    expect(r.level).toBe("ok");
    expect(withinTolerance(r.diff)).toBe(true);
    const g = Object.fromEntries(r.rows.map(x => [x.name, x.grams]));
    expect(g.Pinsa).toBe(230);
    expect(g.Zucchine).toBe(250); // la verdura resta alla sua porzione
    expect(g["Olio EVO"]).toBeLessThanOrEqual(25); // niente mezzo bicchiere d'olio per i grassi
    expect(g["Tartare di manzo magro"] % 5).toBe(0); // grammi da bilancia
  });

  it("se il target non si raggiunge con un piatto sensato lo dice", () => {
    const r = composeMeal([{ name: "Zucchine", per100: zucchine, role: "veg", grams: 300 }, { name: "Olio EVO", per100: olio, role: "fat" }], target);
    expect(r.level).toBe("warn");
    expect(r.diff.carbs_g).toBeLessThan(-50);
  });
});

describe("solutore", () => {
  it("trova la quantità esatta per un ingrediente solo", () => {
    const [g] = solve([{ per100: olio, grams: 0, lo: 0, hi: 100 }], { carbs_g: 0, protein_g: 0, fat_g: 0, kcal: 0 }, { carbs_g: 0, protein_g: 0, fat_g: 10, kcal: 90 });
    expect(g).toBeCloseTo(10, 0);
  });
  it("il costo cresce con lo scostamento", () => {
    expect(cost({ carbs_g: 10 })).toBeGreaterThan(cost({ carbs_g: 2 }));
  });
});

import { COMPOSED, composedMacros, mealSummary } from "../src/lib/dayPlan.js";

describe("pasto composto salvato nel diario", () => {
  const choices = { [COMPOSED]: { items: [
    { name: "Pinsa", grams: 230, per100: pinsa },
    { name: "Olio EVO", grams: 18, per100: olio },
  ] } };
  it("i valori del pasto sono la somma degli alimenti scelti", () => {
    // pinsa 230 g: 101,2 C · 21,6 P · 11 G · 605 kcal; olio 18 g: 18 G · 162 kcal
    expect(composedMacros(choices[COMPOSED])).toEqual({ kcal: 767, carbs: 101, protein: 22, fat: 29 });
  });
  it("il riassunto del pasto elenca gli alimenti composti al posto dei gruppi del piano", () => {
    expect(mealSummary({ groups: [{ key: "x", options: [{ key: "a", components: [{ name: "Pasta", qty: 80, unit: "g" }] }] }] }, choices))
      .toBe("Pinsa 230 g, Olio EVO 18 g");
  });
});

describe("colazione ON rivisitata partendo dagli alimenti del piano (esempio di Nave 7/12)", () => {
  // Target colazione ON: 109 C · 38 P · 18 G · 745 kcal.
  const target = { carbs_g: 109, protein_g: 38, fat_g: 18, kcal: 745 };
  const cornflakes = { carbs_g: 87.4, protein_g: 6.6, fat_g: 0.8, kcal: 367 };
  const whey = { carbs_g: 6, protein_g: 75, fat_g: 6, kcal: 380 };
  const latteRisoCocco = { carbs_g: 10.5, protein_g: 0.1, fat_g: 1.2, kcal: 54 };
  const fruttiBosco = { carbs_g: 7, protein_g: 1, fat_g: 0.3, kcal: 40 };
  const avena = { carbs_g: 66.3, protein_g: 13.4, fat_g: 7, kcal: 371 };
  const piano = [
    { name: "Corn flakes", per100: cornflakes, role: "carbs", prefer: 80 },
    { name: "Whey al cioccolato", per100: whey, role: "protein", prefer: 30 },
    { name: "Latte di riso e cocco", per100: latteRisoCocco, role: "carbs", grams: 300, fixed: true },
    { name: "Crema di mandorle 100%", per100: cremaMandorle, role: "fat", prefer: 20 },
    { name: "Frutti di bosco", per100: fruttiBosco, role: "fruit", grams: 100, fixed: true },
  ];

  it("con gli stessi alimenti le quantità restano quasi quelle del piano", () => {
    const r = composeMeal(piano, target);
    const g = Object.fromEntries(r.rows.map(x => [x.name, x.grams]));
    expect(Math.abs(g["Corn flakes"] - 80)).toBeLessThanOrEqual(10);
    expect(Math.abs(g["Crema di mandorle 100%"] - 20)).toBeLessThanOrEqual(4);
    expect(r.level).toBe("ok");
  });

  it("aggiungendo l'avena (porridge) i corn flakes scendono a topping e la crema si riduce", () => {
    const r = composeMeal([...piano, { name: "Fiocchi d'avena", per100: avena, role: "carbs", grams: 70, fixed: true }], target);
    const g = Object.fromEntries(r.rows.map(x => [x.name, x.grams]));
    expect(g["Corn flakes"]).toBeLessThanOrEqual(35);
    expect(g["Crema di mandorle 100%"]).toBeLessThan(20);
    expect(r.level).toBe("ok");
  });
});
