import { describe, expect, it } from "vitest";
import { exerciseHistory, exerciseList } from "../src/lib/exerciseHistory.js";
import { setTrends } from "../src/lib/workoutTrend.js";
import { dailyValue } from "../src/lib/checkinMath.js";

const workouts = [
  { id: "a", status: "done", performed_on: "2026-12-10", finished_at: "2026-12-10T10:00:00Z" },
  { id: "b", status: "done", performed_on: "2026-12-12", finished_at: "2026-12-12T10:00:00Z", bonus: true },
];
const sets = [
  { id: "s1", workout_id: "a", exercise_name: "Panca piana", set_index: 0, load: 80, reps: 8, done_at: "x" },
  { id: "s2", workout_id: "b", exercise_name: "Panca piana", set_index: 0, load: 100, reps: 3, done_at: "x" },
];

describe("Allenamento bonus (Nave 19/12)", () => {
  it("non entra nello storico degli esercizi della scheda", () => {
    expect(exerciseList(workouts, sets)).toHaveLength(1);
    const h = exerciseHistory(workouts, sets, "Panca piana");
    const loads = JSON.stringify(h);
    expect(loads).toContain("80");
    expect(loads).not.toContain("100");
  });
  it("non entra nei confronti verde/rosso", () => {
    const t = setTrends(workouts, sets);
    expect(t.has("s2")).toBe(false);
  });
});

describe("Note del giorno (Nave 19/12)", () => {
  it("le note del mattino e della sera si sommano", () => {
    const v = dailyValue({
      morning: { values: { day_notes: { v: "Dormito male" } } },
      evening: { values: { day_notes: { v: "Gonfiore dopo cena" } } },
    }, "day_notes")?.v;
    expect(String(v)).toContain("Dormito male");
    expect(String(v)).toContain("Gonfiore dopo cena");
  });
});
