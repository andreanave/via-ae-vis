import { describe, expect, it } from "vitest";
import { areaDistribution, monthGrid, monthStats, shiftMonth, splitAreas, weeksInARow } from "../src/lib/monthReport.js";

const w = (id, day, status = "done", start = "10:00", end = "11:05") => ({ id, performed_on: day, status, started_at: `${day}T${start}:00Z`, finished_at: end && `${day}T${end}:00Z` });
const s = (id, workout_id, exercise_name, load, reps, extra = {}) => ({ id, workout_id, exercise_name, load, reps, done_at: "x", kind: "work", ...extra });

describe("report del mese", () => {
  const workouts = [w("a", "2026-11-03"), w("b", "2026-11-10"), w("c", "2026-11-12", "skipped"), w("d", "2026-12-01"), w("e", "2026-11-20", "in_progress")];
  const sets = [s(1, "a", "Squat", 100, 5), s(2, "a", "Squat", 100, 5), s(3, "b", "Panca piana", 60, 8), s(4, "b", "Panca piana", 40, 10, { kind: "warmup" }), s(5, "b", "Curl", 10, 10, { done_at: null }), s(6, "d", "Squat", 90, 5)];
  it("conta solo sedute fatte e serie di lavoro completate", () => {
    const m = monthStats(workouts, sets, "2026-11");
    expect(m).toMatchObject({ workouts: 2, minutes: 130, volume: 1480, sets: 3, days: ["2026-11-03", "2026-11-10"] });
  });
  it("mese in corso: il mese prima conta solo fino allo stesso giorno", () => {
    expect(monthStats(workouts, sets, "2026-11", 9)).toMatchObject({ workouts: 1, sets: 2, days: ["2026-11-03"] });
    expect(monthStats(workouts, sets, "2026-11", 10).workouts).toBe(2);
  });
  it("zone allenate dalla più alla meno, le altre solo per nome", () => {
    const z = splitAreas([{ name: "Gambe", sets: 0 }, { name: "Petto", sets: 3 }, { name: "Schiena", sets: 8 }]);
    expect(z.done.map(a => a.name)).toEqual(["Schiena", "Petto"]);
    expect(z.none).toEqual(["Gambe"]);
  });
  it("cambia mese anche a cavallo d'anno", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });
  it("settimane di fila: la settimana in corso vuota non rompe la serie", () => {
    const ws = [w("1", "2026-11-17"), w("2", "2026-11-24"), w("3", "2026-12-02")];
    expect(weeksInARow(ws, "2026-12-03")).toBe(3);
    expect(weeksInARow(ws, "2026-12-09")).toBe(3);
    expect(weeksInARow(ws, "2026-12-16")).toBe(0);
  });
  it("distribuzione per zona dal catalogo", () => {
    const cat = [{ name: "Squat", muscle_group: "Quadricipiti" }, { name: "Panca piana", muscle_group: "Pettorali" }];
    const d = areaDistribution(workouts, sets, "2026-11", cat);
    expect(d.find(r => r.name === "Gambe")).toMatchObject({ sets: 2 });
    expect(d.find(r => r.name === "Petto")).toMatchObject({ sets: 1 });
  });
  it("calendario da lunedì con caselle vuote", () => {
    const g = monthGrid("2026-12");
    expect(g[0]).toBeNull();
    expect(g[1]).toBe("2026-12-01");
    expect(g.length % 7).toBe(0);
  });
});
