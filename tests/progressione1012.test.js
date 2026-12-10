// Progressione dei carichi e serie target (Nave 10/12, regole del suo PDF "Istruzioni allenamento").
import { describe, expect, it } from "vitest";
import { progressionFor, progressionRule, repsCheck, repsGoal, rmMethod } from "../src/lib/progression.js";
import { applyRows } from "../src/lib/programEdit.js";

const prevOf = (...sets) => ({ workout: { id: "w" }, sets: sets.map(([load, reps], i) => ({ set_index: i, load, reps })) });

describe("serie target in RM", () => {
  const ex = { sets: 3, reps: "12", load: "Target set @ 12RM" };
  it("riconosce i modi di scriverla", () => {
    expect(rmMethod(ex)).toEqual({ rm: 12 });
    expect(rmMethod({ load: "Serie target: 3 @ 15 RM" })).toEqual({ rm: 15 });
    expect(rmMethod({ load: "Serie target", reps: "10" })).toEqual({ rm: 10 });
    expect(rmMethod({ load: "Carico fisso", reps: "8-12" })).toBeNull();
  });
  it("nessun avviso sulle ripetizioni, né sulla prima né sulle altre serie", () => {
    expect(repsCheck(ex, 0, 16)).toBeNull();
    expect(repsCheck(ex, 1, 9)).toBeNull();
    expect(repsCheck(ex, 2, 5)).toBeNull();
    expect(repsGoal(ex, 0)).toBe("12");
    expect(repsGoal(ex, 1)).toBe("max");
  });
  it("si sale solo con RM + 5 nella prima serie, qualunque cosa succeda dopo", () => {
    expect(progressionFor(ex, prevOf([40, 16], [40, 9], [40, 5]))).toBeNull();
    const p = progressionFor(ex, prevOf([40, 17], [40, 8], [40, 6]));
    expect(p).toMatchObject({ from: 40, to: 42.5, loads: { 0: 42.5, 1: 42.5, 2: 42.5 } });
  });
});

describe("carico fisso", () => {
  const ex = { sets: 3, reps: "8-13", load: "Carico fisso" };
  it("avvisa sotto e sopra l'intervallo", () => {
    expect(repsCheck(ex, 0, 7)).toBe("low");
    expect(repsCheck(ex, 0, 14)).toBe("high");
    expect(repsCheck(ex, 0, 10)).toBeNull();
  });
  it("propone di salire solo quando tutte le serie sono al massimo", () => {
    expect(progressionFor(ex, prevOf([10, 13], [10, 13], [10, 12]))).toBeNull();
    expect(progressionFor(ex, prevOf([10, 13], [10, 13], [10, 13]))).toMatchObject({ from: 10, to: 11, partial: false });
    expect(progressionFor(ex, prevOf([60, 13], [60, 13], [60, 13])).to).toBe(62.5);
  });
  it("l'approccio secondario non cambia la regola; myo-reps e drop set da soli non propongono", () => {
    expect(progressionFor({ ...ex, load: "Carico fisso + drop meccanico" }, prevOf([10, 13], [10, 13], [10, 13]))).not.toBeNull();
    expect(progressionFor({ ...ex, load: "Myo-reps" }, prevOf([10, 13], [10, 13], [10, 13]))).toBeNull();
    expect(progressionFor({ ...ex, load: "Drop set" }, prevOf([10, 13], [10, 13], [10, 13]))).toBeNull();
  });
  it("a corpo libero senza zavorra niente proposta", () => {
    expect(progressionFor({ ...ex, bodyweight: true }, prevOf([0, 13], [0, 13], [0, 13]))).toBeNull();
  });
});

describe("back-off e add-on", () => {
  const base = { sets: 1, reps: "", load: "Back-off", set_details: [] };
  const ex = { ...base, ...applyRows(base, [{ sets: 1, reps: "5-7" }, { sets: 1, reps: "8-13" }]) };
  it("back-off carico: sale solo la serie arrivata al massimo", () => {
    expect(progressionRule(ex)).toBe("each");
    const p = progressionFor(ex, prevOf([10, 7], [5, 11]));
    expect(p.loads).toEqual({ 0: 11 });
    expect(p.partial).toBe(true);
  });
  it("back-off intensità: conta solo la prima serie", () => {
    const bi = { ...ex, load: "Back-off intensità" };
    expect(progressionRule(bi)).toBe("first");
    expect(progressionFor(bi, prevOf([10, 6], [5, 13]))).toBeNull();
    expect(progressionFor(bi, prevOf([10, 7], [5, 13])).loads).toEqual({ 0: 11 });
  });
});

describe("righe di serie con carico e nota (al posto di Imposta ogni serie)", () => {
  it("un top set e un back-off sono due righe con carico diverso", () => {
    const base = { sets: 3, reps: "6", set_details: [] };
    const ex = { ...base, ...applyRows(base, [{ sets: 1, reps: "6", load: "100 kg" }, { sets: 2, reps: "10", load: "80 kg", note: "Back-off" }]) };
    expect(ex.set_details.map(d => d.load)).toEqual(["100 kg", "80 kg", "80 kg"]);
    expect(ex.set_details[2].note).toBe("Back-off");
  });
});
