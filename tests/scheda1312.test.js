// Costruttore scheda 13/12: ripetizioni fisse, a range, RM, secondi, a cedimento o libere; approccio per riga.
import { describe, expect, it } from "vitest";
import { repMode, modeForApproach } from "../src/features/training/ExerciseSheet.jsx";
import { applyRows, exerciseRows, exerciseSummary } from "../src/lib/programEdit.js";
import { setTarget } from "../src/lib/trainingRotation.js";

describe("modo delle ripetizioni", () => {
  it("si legge dal testo", () => {
    expect(repMode("8")).toBe("fixed");
    expect(repMode("8-12")).toBe("range");
    expect(repMode("15 RM")).toBe("rm");
    expect(repMode("30 s")).toBe("seconds");
    expect(repMode("max")).toBe("max");
    expect(repMode("10+5+5")).toBe("free");
    expect(repMode("")).toBe(null);
  });
  it("l'approccio suggerisce i campi", () => {
    expect(modeForApproach("Isometrica")).toBe("seconds");
    expect(modeForApproach("Serie target")).toBe("rm");
    expect(modeForApproach("Carico fisso")).toBe(null);
  });
});

describe("approccio per riga", () => {
  const ex = { load: "Carico fisso", sets: 1, reps: "", set_details: [] };
  const saved = { ...ex, ...applyRows(ex, [{ sets: 1, reps: "6" }, { sets: 2, reps: "10-12", approach: "Back-off carico" }]) };
  it("resta salvato serie per serie e torna nelle righe", () => {
    expect(saved.sets).toBe(3);
    expect(exerciseRows(saved).map(r => r.approach || "")).toEqual(["", "Back-off carico"]);
    expect(exerciseSummary(saved)).toContain("Back-off carico: 2 × 10-12");
  });
  it("l'atleta lo vede sulla serie", () => {
    expect(setTarget(saved, 1).note).toBe("Back-off carico");
    expect(setTarget(saved, 0).approach).toBe("Carico fisso");
  });
});
