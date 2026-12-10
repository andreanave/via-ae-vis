import { describe, expect, it } from "vitest";
import { dailySeries, liftHistory, rangeStats, weeksInRange, workoutWeeksInRange } from "../src/lib/progress.js";
import { dayFields, dayProgress, flowKeys } from "../src/lib/dayReport.js";

const e = (day, moment, values) => ({ day, moment, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { v }])) });
const entries = [
  e("2026-11-24", "morning", { weight: 82.0, energy: 6 }), e("2026-11-24", "evening", { steps: 8000, energy: 8 }),
  e("2026-11-25", "evening", { steps: 7000 }),
  e("2026-11-27", "morning", { weight: 81.6 }), e("2026-11-27", "evening", { steps: 1000 }),
  e("2026-11-30", "morning", { weight: 81.2 }),
];

describe("andamento 10/12", () => {
  it("giorno per giorno: media di mattino e sera dello stesso giorno, giorni vuoti a null", () => {
    const d = dailySeries(entries, "energy", { from: "2026-11-23", to: "2026-11-25" });
    expect(d.map(p => p.value)).toEqual([null, 7, null]);
    expect(d[1].count).toBe(2);
  });

  it("numeri del periodo sui singoli giorni, con minimo e massimo datati", () => {
    const s = rangeStats(entries, "steps", { from: "2026-11-23", to: "2026-11-30" });
    expect(s.days).toBe(3);
    expect(s.mean).toBeCloseTo(16000 / 3);
    expect(s.min).toMatchObject({ x: "2026-11-27", value: 1000 });
    expect(s.max).toMatchObject({ x: "2026-11-24", value: 8000 });
    const w = rangeStats(entries, "weight", { from: "2026-11-23", to: "2026-11-30" });
    expect(w.change).toBeCloseTo(-0.8);
    expect(rangeStats(entries, "weight", { from: "2026-12-01", to: "2026-12-05" }).mean).toBeNull();
  });

  it("settimane del periodo: tagliate ai bordi e segnate come parziali", () => {
    const w = weeksInRange(entries, "weight", { from: "2026-11-25", to: "2026-11-30", weekday: 0 });
    expect(w.map(x => x.end)).toEqual(["2026-11-29", "2026-12-06"]);
    expect(w[0]).toMatchObject({ value: 81.6, count: 1, partial: true }); // il 24 è fuori dal periodo
    expect(w[1]).toMatchObject({ value: 81.2, count: 1, partial: true });
    const s = workoutWeeksInRange([{ performed_on: "2026-11-26", status: "done" }, { performed_on: "2026-11-24", status: "done" }], { from: "2026-11-25", to: "2026-11-30" });
    expect(s[0]).toMatchObject({ done: 1, skipped: 0 });
  });

  it("carichi: tutti gli esercizi, serie più pesante per seduta con le ripetizioni", () => {
    const workouts = [{ id: "a", performed_on: "2026-11-20", status: "done" }, { id: "b", performed_on: "2026-11-27", status: "done" }];
    const sets = [
      { workout_id: "a", exercise_name: "Squat", load: 100, reps: 5 }, { workout_id: "a", exercise_name: "Squat", load: 100, reps: 6 },
      { workout_id: "b", exercise_name: "Squat", load: 105, reps: 4 }, { workout_id: "b", exercise_name: "Curl", load: 12, reps: 10 },
    ];
    const h = liftHistory(sets, workouts);
    expect(h.map(l => l.name)).toEqual(["Squat", "Curl"]);
    expect(h[0].points).toEqual([{ x: "2026-11-20", value: 100, reps: 6 }, { x: "2026-11-27", value: 105, reps: 4 }]);
    expect(h[0].best).toMatchObject({ value: 105 });
  });
});

describe("check-in: voci facoltative nel flusso", () => {
  const config = { morning: ["sleep_hours", "sleep_notes", "weight"], evening: ["steps", "nutrition_notes"], weekly: [], weekday: 0 };
  it("il flusso contiene anche le note facoltative, nell'ordine; il conteggio guarda solo le altre", () => {
    const fields = dayFields(config);
    expect(flowKeys(fields, "morning")).toEqual(["sleep_hours", "sleep_notes", "weight"]);
    expect(flowKeys(fields, "evening")).toEqual(["steps", "nutrition_notes"]);
    expect(fields.find(f => f.key === "sleep_notes").optional).toBe(true);
    expect(dayProgress(config, []).total).toBe(3);
  });
});
