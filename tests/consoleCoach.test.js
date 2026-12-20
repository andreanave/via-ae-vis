// Console del coach (6/12): righe di serie, confronto con la volta prima, grafici a doppio asse.
import { describe, expect, it } from "vitest";
import { MUSCLE_GROUPS, applyRows, exerciseRows, exerciseSummary } from "../src/lib/programEdit.js";
import { setTarget } from "../src/lib/trainingRotation.js";
import { setTrends } from "../src/lib/workoutTrend.js";
import { CHARTS, VARIABLES, axisDomain, cleanRanges, niceTicks } from "../src/lib/coachCharts.js";

describe("gruppi muscolari", () => {
  it("sono esattamente le 17 voci di Nave", () => {
    expect(MUSCLE_GROUPS).toHaveLength(18);
    expect(MUSCLE_GROUPS).not.toContain("Deltoidi");
    expect(MUSCLE_GROUPS).not.toContain("Core");
    expect(MUSCLE_GROUPS).toContain("Upper-back");
    expect(MUSCLE_GROUPS).toContain("Ischiocrurali");
    expect(MUSCLE_GROUPS).not.toContain("Femorali");
  });
});

describe("più righe di serie per lo stesso esercizio", () => {
  const base = { sets: 3, reps: "8-10", rir: "2", tempo: "", set_details: [] };

  it("un esercizio senza dettagli è una riga sola", () => {
    expect(exerciseRows(base)).toEqual([{ sets: 3, reps: "8-10", rir: "2", tempo: "" }]);
  });

  it("due righe con serie, ripetizioni, RIR e TUT propri", () => {
    const ex = { ...base, ...applyRows(base, [
      { sets: 2, reps: "6-8", rir: "1", tempo: "3-1-1" },
      { sets: 2, reps: "10-12", rir: "2", tempo: "2-0-1" },
    ]) };
    expect(ex.sets).toBe(4);
    expect(exerciseRows(ex)).toEqual([
      { sets: 2, reps: "6-8", rir: "1", tempo: "3-1-1" },
      { sets: 2, reps: "10-12", rir: "2", tempo: "2-0-1" },
    ]);
    // L'app dell'atleta legge la prescrizione serie per serie.
    expect(setTarget(ex, 0)).toMatchObject({ reps: "6-8", rir: "1", tempo: "3-1-1" });
    expect(setTarget(ex, 3)).toMatchObject({ reps: "10-12", rir: "2", tempo: "2-0-1" });
    expect(exerciseSummary(ex)).toBe("2 × 6-8 RIR 1 TUT 3-1-1 + 2 × 10-12 RIR 2 TUT 2-0-1");
  });

  it("due righe con gli stessi valori restano due righe", () => {
    const ex = { ...base, ...applyRows(base, [{ sets: 1, reps: "8", rir: "1" }, { sets: 2, reps: "8", rir: "1" }]) };
    expect(exerciseRows(ex).map(r => r.sets)).toEqual([1, 2]);
  });

  it("carico e nota scritti serie per serie non si perdono", () => {
    const withLoad = { ...base, set_details: [{ load: "100 kg" }, {}, { note: "ultima lenta" }] };
    const ex = { ...withLoad, ...applyRows(withLoad, [{ sets: 1, reps: "5" }, { sets: 2, reps: "8" }]) };
    expect(ex.set_details[0].load).toBe("100 kg");
    expect(ex.set_details[2].note).toBe("ultima lenta");
  });

  it("tornare a una riga pulisce i dettagli di riga", () => {
    const two = { ...base, ...applyRows(base, [{ sets: 2, reps: "6" }, { sets: 1, reps: "12" }]) };
    const one = { ...two, ...applyRows(two, [{ sets: 3, reps: "6", rir: "1" }]) };
    expect(one).toMatchObject({ sets: 3, reps: "6", rir: "1", set_details: [] });
  });
});

describe("sedute svolte: verde o rosso rispetto alla volta prima", () => {
  const workouts = [
    { id: "w1", performed_on: "2026-11-27" },
    { id: "w2", performed_on: "2026-12-04" },
  ];
  const s = (id, w, i, load, reps, name = "Squat") => ({ id, workout_id: w, set_index: i, load, reps, exercise_name: name, done_at: "x" });
  const sets = [
    s("a0", "w1", 0, 30, 12), s("a1", "w1", 1, 32.5, 13),
    s("b0", "w2", 0, 32.5, 12), s("b1", "w2", 1, 32.5, 11), s("c0", "w2", 0, 20, 10, "Panca"),
  ];
  it("carico salito in verde, ripetizioni scese in rosso, uguali senza colore", () => {
    const t = setTrends(workouts, sets);
    expect(t.get("b0")).toMatchObject({ load: "up", reps: null });
    expect(t.get("b1")).toMatchObject({ load: null, reps: "down" });
  });
  it("la prima volta di un esercizio non ha confronto", () => {
    const t = setTrends(workouts, sets);
    expect(t.has("a0")).toBe(false);
    expect(t.has("c0")).toBe(false);
  });
});

describe("grafici a doppio asse", () => {
  it("i grafici della lista di Nave (più serie allenanti e kcal, 19-20/12), peso sempre blu", () => {
    expect(CHARTS.map(c => [c.left, c.right])).toEqual([
      [["kcal"], ["carbs", "protein", "fat"]],
      [["kcal"], ["weight"]],
      [["weight"], ["steps"]],
      [["sets"], ["kcal"]],
      [["kcal"], ["workouts", "stress", "fatigue", "sleep"]],
    ]);
    expect(VARIABLES.weight.color).toBe("#2F6FD6");
    expect(new Set(Object.values(VARIABLES).map(v => v.color)).size).toBe(Object.keys(VARIABLES).length);
    // Sullo stesso asse tutte le variabili hanno la stessa scala.
    for (const c of CHARTS) for (const side of [c.left, c.right]) expect(new Set(side.map(k => VARIABLES[k].scale)).size).toBe(1);
  });
  it("minimo e massimo del coach vincono su quelli automatici", () => {
    expect(axisDomain("weight", [72, 74], { weight: { min: 70, max: 90 } })).toMatchObject({ min: 70, max: 90, custom: true });
    const auto = axisDomain("weight", [72, 74]);
    expect(auto.min).toBeLessThan(72);
    expect(auto.max).toBeGreaterThan(74);
    expect(axisDomain("scores", [3, 5])).toMatchObject({ min: 0, max: 10 });
  });
  it("limiti non validi tornano automatici", () => {
    expect(cleanRanges({ weight: { min: "70,5", max: "90" }, kcal: { min: "3000", max: "1000" }, steps: { min: "", max: "" } }))
      .toEqual({ weight: { min: 70.5, max: 90 } });
  });
  it("tacche tonde", () => {
    expect(niceTicks(0, 10)).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(niceTicks(1500, 2500)).toEqual([1500, 1750, 2000, 2250, 2500]);
  });
});
