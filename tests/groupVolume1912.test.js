import { describe, expect, it } from "vitest";
import { groupVolume, lastWeeks, workoutVolumes } from "../src/lib/groupVolume.js";
import { crossWeeks } from "../src/lib/crossWeek.js";

const catalog = [{ name: "Curl manubri", muscle_group: "Bicipiti" }, { name: "Pushdown", muscle_group: "Tricipiti" }];
const workouts = [
  { id: "w1", performed_on: "2026-12-14", status: "done" },
  { id: "w2", performed_on: "2026-12-16", status: "done" },
  { id: "w3", performed_on: "2026-12-17", status: "skipped" },
];
const t = "2026-12-14T10:00:00Z";
const sets = [
  { workout_id: "w1", exercise_name: "Curl manubri", load: 10, reps: 10, done_at: t },
  { workout_id: "w1", exercise_name: "Curl manubri", load: 6, reps: 12, done_at: t, kind: "warmup" },
  { workout_id: "w2", exercise_name: "pushdown", load: 20, reps: 12, done_at: t },
  { workout_id: "w2", exercise_name: "Esercizio libero", load: 5, reps: 5, done_at: t },
  { workout_id: "w2", exercise_name: "Pushdown", load: 20, reps: 12, done_at: null },
  { workout_id: "w3", exercise_name: "Pushdown", load: 99, reps: 99, done_at: t },
];

describe("volume per gruppo muscolare (19/12)", () => {
  it("conta solo serie allenanti fatte delle sedute fatte, col gruppo dal catalogo", () => {
    const rows = groupVolume({ workouts, sets, catalog, from: "2026-12-14", to: "2026-12-20" });
    const by = Object.fromEntries(rows.map(r => [r.group, r]));
    expect(by.Bicipiti).toMatchObject({ sets: 1, volume: 100 });
    expect(by.Tricipiti).toMatchObject({ sets: 1, volume: 240 });
    expect(by["Senza gruppo"]).toMatchObject({ sets: 1, volume: 25 });
    expect(by.Bicipiti.perWeek.sets).toBe(1);
  });
  it("media a settimana su più settimane e periodo dalle ultime n settimane", () => {
    const p = lastWeeks("2026-12-20", 4);
    expect(p).toEqual({ from: "2026-11-23", to: "2026-12-20" });
    const rows = groupVolume({ workouts, sets, catalog, ...p });
    expect(rows.find(r => r.group === "Bicipiti").perWeek.sets).toBeCloseTo(0.25);
  });
  it("volume settimanale nei grafici del coach", () => {
    const vols = workoutVolumes(sets);
    expect(vols.get("w2")).toBe(265);
    const ws = workouts.map(w => ({ ...w, volume: w.status === "done" ? vols.get(w.id) || 0 : null }));
    const rows = crossWeeks({ workouts: ws, today: "2026-12-20", weekday: 0, weeks: 2 });
    expect(rows.at(-1).volume).toBe(365);
    expect(rows[0].volume).toBeNull();
  });
});
