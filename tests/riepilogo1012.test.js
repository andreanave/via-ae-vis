// Riepilogo variazioni del coach (Nave 10/12).
import { describe, expect, it } from "vitest";
import { athleteDigest } from "../src/lib/coachDigest.js";
import { exerciseHistory, exerciseList, estimate1RM, historyPoints } from "../src/lib/exerciseHistory.js";

describe("riepilogo variazioni", () => {
  it("solo quello che si discosta dal piano, dal giorno indicato", () => {
    const items = athleteDigest({
      since: "2026-12-03",
      meals: [
        { kind: "meal", day: "2026-12-04", item_key: "pranzo", item_name: "Pranzo", status: "skipped", choices: {} },
        { kind: "meal", day: "2026-12-05", item_key: "cena", item_name: "Cena", status: "done", choices: { carbo: "Riso" } },
        { kind: "meal", day: "2026-12-01", item_key: "cena", item_name: "Cena", status: "skipped", choices: {} },
      ],
      workouts: [{ status: "skipped", performed_on: "2026-12-06", session_name: "Upper 1" }],
      overrides: [{ day: "2026-12-07", kind: "rest" }],
      entries: [{ day: "2026-12-01", values: { weight: { v: 80 } } }, { day: "2026-12-08", values: { weight: { v: 78.8 } } }],
    });
    expect(items.map(i => i.text)).toEqual([
      "Pranzo: Saltato", "Seduta saltata: Upper 1", "Giorno spostato: riposo", "Peso −1,2 kg (da 80 a 78,8)",
    ]);
  });
  it("il pasto extra non ripete il nome (giro di prove 21/12)", () => {
    const choices = { "@composto": { items: [{ name: "Birra", grams: 400, per100: { kcal: 43 } }], offPlan: { mode: "extra", via: "manual" } } };
    const [x] = athleteDigest({ since: "2026-12-03", meals: [{ kind: "meal", day: "2026-12-04", item_key: "extra:1", item_name: "Pasto extra", status: "done", choices }] });
    expect(x.text).toMatch(/^Pasto extra: Birra 400 g/);
  });
  it("mezzo chilo in più non è una variazione", () => {
    expect(athleteDigest({ since: "2026-12-03", entries: [{ day: "2026-12-01", values: { weight: { v: 80 } } }, { day: "2026-12-05", values: { weight: { v: 80.5 } } }] })).toEqual([]);
  });
});

describe("storico del singolo esercizio", () => {
  const workouts = [
    { id: "a", status: "done", performed_on: "2026-12-01" },
    { id: "b", status: "done", performed_on: "2026-12-04" },
    { id: "c", status: "skipped", performed_on: "2026-12-06" },
  ];
  const s = (w, i, load, reps, extra = {}) => ({ workout_id: w, set_index: i, load, reps, exercise_name: "Panca", done_at: "x", ...extra });
  const sets = [s("a", 0, 60, 10), s("a", 1, 60, 8), s("a", -1, 30, 10, { kind: "warmup" }), s("b", 0, 62.5, 9), s("b", 1, 62.5, 8),
    { workout_id: "b", set_index: 0, load: 20, reps: 12, exercise_name: "Curl", done_at: "x" }];
  it("sedute in ordine, senza riscaldamento, con record", () => {
    const h = exerciseHistory(workouts, sets, "panca");
    expect(h.sessions.map(x => [x.day, x.top.load, x.sets.length])).toEqual([["2026-12-01", 60, 2], ["2026-12-04", 62.5, 2]]);
    expect(h.records.load.day).toBe("2026-12-04");
    expect(h.records.reps.day).toBe("2026-12-01");
    expect(historyPoints(h.sessions, "volume").map(p => p.value)).toEqual([1080, 1062.5]);
  });
  it("elenco degli esercizi fatti, dal più recente", () => {
    expect(exerciseList(workouts, sets).map(e => [e.name, e.count])).toEqual([["Panca", 2], ["Curl", 1]]);
  });
  it("1RM stimato solo fino a 12 ripetizioni", () => {
    expect(estimate1RM(100, 5)).toBe(116.7);
    expect(estimate1RM(100, 15)).toBeNull();
  });
});
