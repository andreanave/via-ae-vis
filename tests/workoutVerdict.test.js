import { describe, expect, it } from "vitest";
import { setTrends, setVerdict, workoutVerdicts } from "../src/lib/workoutTrend.js";

describe("diario del coach colorato da solo (Nave 21/12)", () => {
  it("più carico con una ripetizione in meno è un miglioramento se il massimale stimato sale", () => {
    expect(setVerdict({ load: 82.5, reps: 7 }, { load: 80, reps: 8 })).toBe("up");
    expect(setVerdict({ load: 80, reps: 6 }, { load: 80, reps: 8 })).toBe("down");
    expect(setVerdict({ load: 80, reps: 8 }, { load: 80, reps: 8 })).toBe(null);
  });
  it("a corpo libero contano le ripetizioni; con un elastico diverso non si giudica", () => {
    expect(setVerdict({ load: 0, reps: 12 }, { load: 0, reps: 10 })).toBe("up");
    expect(setVerdict({ resistance: "rosso", reps: 8 }, { resistance: "giallo", reps: 10 })).toBe(null);
  });
  it("conta serie migliorate e peggiorate di una seduta", () => {
    const workouts = [{ id: "a", performed_on: "2026-12-10" }, { id: "b", performed_on: "2026-12-17" }];
    const sets = [
      { id: "a1", workout_id: "a", exercise_name: "Panca", set_index: 0, load: 80, reps: 8, done_at: "x" },
      { id: "a2", workout_id: "a", exercise_name: "Panca", set_index: 1, load: 80, reps: 8, done_at: "x" },
      { id: "b1", workout_id: "b", exercise_name: "Panca", set_index: 0, load: 82.5, reps: 8, done_at: "x" },
      { id: "b2", workout_id: "b", exercise_name: "Panca", set_index: 1, load: 80, reps: 6, done_at: "x" },
    ];
    const t = setTrends(workouts, sets);
    expect(workoutVerdicts(t, sets.filter(s => s.workout_id === "b"))).toEqual({ up: 1, down: 1 });
  });
});
