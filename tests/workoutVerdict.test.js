import { describe, expect, it } from "vitest";
import { outOfRangeSets, setTrends, setVerdict, workoutVerdicts } from "../src/lib/workoutTrend.js";

describe("diario del coach colorato da solo (Nave 21/12)", () => {
  it("più carico è sempre un miglioramento, anche con meno ripetizioni (Nave 24/12)", () => {
    expect(setVerdict({ load: 105, reps: 5 }, { load: 100, reps: 6 })).toBe("up");
    expect(setVerdict({ load: 102.5, reps: 5 }, { load: 100, reps: 8 })).toBe("up"); // anche se il massimale stimato scende
    expect(setVerdict({ load: 5, reps: 6 }, { load: 0, reps: 10 })).toBe("up"); // zavorra aggiunta
    expect(setVerdict({ load: 105, reps: 0 }, { load: 100, reps: 6 })).toBe("down"); // serie non riuscita
    expect(setVerdict({ load: 105, reps: null }, { load: 100, reps: 6 })).toBe(null);
  });
  it("meno carico: migliora solo se le ripetizioni in più lo compensano", () => {
    expect(setVerdict({ load: 95, reps: 6 }, { load: 100, reps: 6 })).toBe("down");
    expect(setVerdict({ load: 97.5, reps: 9 }, { load: 100, reps: 6 })).toBe("up");
    expect(setVerdict({ load: 0, reps: 10 }, { load: 5, reps: 6 })).toBe(null);
    expect(setVerdict({ load: 0, reps: 6 }, { load: 5, reps: 6 })).toBe("down");
  });
  it("a parità di carico contano le ripetizioni", () => {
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

describe("ripetizioni fuori da quelle richieste (Nave 24/12)", () => {
  const version = (saved_at, ex) => ({ program_id: "p", saved_at, snapshot: { sessions: [{ id: "s", exercises: [{ id: "e", name: "Panca", sets: 3, load: "Carico fisso", set_details: [], ...ex }] }] } });
  const w = { id: "w", program_id: "p", performed_on: "2026-12-17", started_at: "2026-12-17T17:00:00Z" };
  const set = (id, set_index, reps, more) => ({ id, workout_id: "w", session_exercise_id: "e", exercise_name: "Panca", set_index, load: 100, reps, done_at: "x", ...more });
  const six = [version("2026-12-01T10:00:00Z", { reps: "6-8" })];

  it("5 e 9 con 6-8 sono fuori, 6 e 8 no", () => {
    const out = outOfRangeSets([w], [set("a", 0, 5), set("b", 1, 9), set("c", 2, 6), set("d", 2, 8)], six);
    expect([...out]).toEqual([["a", { side: "low", range: "6-8" }], ["b", { side: "high", range: "6-8" }]]);
  });
  it("una serie può essere migliorata e fuori range insieme", () => {
    const before = { ...w, id: "w0", performed_on: "2026-12-10", started_at: "2026-12-10T17:00:00Z" };
    const sets = [set("a0", 0, 6, { workout_id: "w0" }), set("a", 0, 5, { load: 105 })];
    expect(setTrends([w, before], sets).get("a").verdict).toBe("up");
    expect(outOfRangeSets([w, before], sets, six).get("a").side).toBe("low");
  });
  it("vale la scheda di quando si è allenato, non quella cambiata dopo", () => {
    const later = [...six, version("2026-12-17T20:00:00Z", { reps: "10-12" })];
    expect(outOfRangeSets([w], [set("a", 0, 7)], later).size).toBe(0);
    expect(outOfRangeSets([{ ...w, started_at: "2026-12-18T17:00:00Z" }], [set("a", 0, 7)], later).get("a")).toEqual({ side: "low", range: "10-12" });
    expect(outOfRangeSets([{ ...w, started_at: "2026-11-20T17:00:00Z" }], [set("a", 0, 5)], later).get("a").range).toBe("6-8");
  });
  it("ogni riga di serie ha il suo intervallo e il suo approccio", () => {
    const rows = [version("2026-12-01T10:00:00Z", { reps: "5-7", set_details: [{ row: 0, reps: "5-7" }, { row: 1, reps: "8-11" }, { row: 2, reps: "12", approach: "Target set @ 12RM" }] })];
    const out = outOfRangeSets([w], [set("a", 0, 6), set("b", 1, 7), set("c", 2, 15)], rows);
    expect([...out]).toEqual([["b", { side: "low", range: "8-11" }]]);
  });
  it("niente segnale su riscaldamento, serie aggiunte, bonus, serie target, testo libero o senza versioni", () => {
    const sets = [set("a", 0, 3, { kind: "warmup" }), set("b", 3, 3, { extra: true }), set("c", 0, null), set("d", 0, 3, { done_at: null })];
    expect(outOfRangeSets([w], sets, six).size).toBe(0);
    expect(outOfRangeSets([{ ...w, bonus: true }], [set("a", 0, 3)], six).size).toBe(0);
    expect(outOfRangeSets([w], [set("a", 0, 20)], [version("2026-12-01T10:00:00Z", { reps: "12", load: "Target set @ 12RM" })]).size).toBe(0);
    expect(outOfRangeSets([w], [set("a", 0, 20)], [version("2026-12-01T10:00:00Z", { reps: "max" })]).size).toBe(0);
    expect(outOfRangeSets([w], [set("a", 0, 3)], []).size).toBe(0);
  });
});
