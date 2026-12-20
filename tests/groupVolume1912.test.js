import { describe, expect, it } from "vitest";
import { groupWeekly, weekEnds, workoutSetCounts } from "../src/lib/groupVolume.js";
import { crossWeeks } from "../src/lib/crossWeek.js";

const catalog = [{ name: "Curl manubri", muscle_group: "Bicipiti" }, { name: "Pushdown", muscle_group: "Tricipiti" }];
const workouts = [
  { id: "w0", performed_on: "2026-12-09", status: "done" },
  { id: "w1", performed_on: "2026-12-14", status: "done" },
  { id: "w2", performed_on: "2026-12-16", status: "done" },
  { id: "w3", performed_on: "2026-12-17", status: "skipped" },
];
const t = "2026-12-14T10:00:00Z";
const sets = [
  { workout_id: "w0", exercise_name: "Curl manubri", load: 10, reps: 8, done_at: t },
  { workout_id: "w1", exercise_name: "Curl manubri", load: 10, reps: 10, done_at: t },
  { workout_id: "w1", exercise_name: "Curl manubri", load: 6, reps: 12, done_at: t, kind: "warmup" },
  { workout_id: "w2", exercise_name: "pushdown", load: 20, reps: 12, done_at: t },
  { workout_id: "w2", exercise_name: "Pushdown", load: 20, reps: 10, reps_strong: 12, done_at: t },
  { workout_id: "w2", exercise_name: "Esercizio libero", load: 5, reps: 5, done_at: t },
  { workout_id: "w2", exercise_name: "Pushdown", load: 20, reps: 12, done_at: null },
  { workout_id: "w3", exercise_name: "Pushdown", load: 99, reps: 99, done_at: t },
];

describe("volume per gruppo muscolare, settimana per settimana (20/12)", () => {
  it("settimane che finiscono nel giorno di consegna del report", () => {
    expect(weekEnds("2026-12-20", 0, 3)).toEqual(["2026-12-06", "2026-12-13", "2026-12-20"]);
  });
  it("serie e ripetizioni per gruppo e settimana: solo serie allenanti fatte delle sedute fatte", () => {
    const { weeks, groups } = groupWeekly({ workouts, sets, catalog, today: "2026-12-20", weekday: 0, weeks: 2 });
    expect(weeks).toEqual(["2026-12-13", "2026-12-20"]);
    const by = Object.fromEntries(groups.map(g => [g.group, g]));
    expect(by.Bicipiti).toMatchObject({ sets: [1, 1], reps: [8, 10] });
    // Unilaterale: contano le ripetizioni di un arto (reps = debole), come per i bilaterali.
    expect(by.Tricipiti).toMatchObject({ sets: [0, 2], reps: [0, 22] });
    expect(by["Senza gruppo"]).toMatchObject({ sets: [0, 1], reps: [0, 5] });
  });
  it("serie allenanti totali della settimana nel grafico «Serie allenanti e kcal» del Report", () => {
    const counts = workoutSetCounts(sets);
    expect(counts.get("w1")).toBe(1);
    expect(counts.get("w2")).toBe(3);
    const ws = workouts.map(w => ({ ...w, sets: w.status === "done" ? counts.get(w.id) || 0 : null }));
    const rows = crossWeeks({ workouts: ws, today: "2026-12-20", weekday: 0, weeks: 3 });
    expect(rows.map(r => r.sets)).toEqual([null, 1, 4]);
  });
});
