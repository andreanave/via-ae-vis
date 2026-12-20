import { describe, expect, it } from "vitest";
import { lastWarmup, warmupPlan } from "../src/lib/warmup.js";

const ex = { id: "se-1", name: "Panca piana" };

describe("riscaldamento scritto a mano (Nave 20/12)", () => {
  it("senza niente di scritto propone il calcolo dal carico allenante", () => {
    const plan = warmupPlan({ count: 2, workLoad: 80, memory: [] });
    expect(plan).toHaveLength(2);
    expect(plan.map(r => [r.suggestLoad, r.suggestReps])).toEqual([[50, 8], [65, 4]]);
    expect(plan.every(r => r.load == null && r.reps == null)).toBe(true);
  });

  it("la volta dopo propone i carichi scritti l'ultima volta, anche una riga in più", () => {
    const workouts = [
      { id: "w1", performed_on: "2026-12-10", warmups: { "se-1": [{ name: "Panca piana", load: 40, reps: 10 }] } },
      { id: "w2", performed_on: "2026-12-15", warmups: { "se-1": [{ name: "Panca piana", load: 45, reps: 10 }, { load: 60, reps: 5 }, { load: 70, reps: 2 }] } },
    ];
    const memory = lastWarmup({ exercise: ex, workouts, excludeWorkoutId: "oggi" });
    expect(memory).toEqual([{ load: 45, reps: 10 }, { load: 60, reps: 5 }, { load: 70, reps: 2 }]);
    const plan = warmupPlan({ count: 2, workLoad: 80, memory });
    expect(plan).toHaveLength(3);
    expect(plan[0]).toMatchObject({ suggestLoad: 45, suggestReps: 10, fromMemory: true });
  });

  it("ritrova il riscaldamento per nome se la scheda è cambiata (o era un bonus)", () => {
    const workouts = [{ id: "w1", performed_on: "2026-12-12", warmups: { "b-panca-piana": [{ name: "panca piana ", load: 30, reps: 12 }] } }];
    expect(lastWarmup({ exercise: ex, workouts })).toEqual([{ load: 30, reps: 12 }]);
  });

  it("le righe scritte oggi decidono quante sono, anche dopo averne tolta una", () => {
    const memory = [{ load: 45, reps: 10 }, { load: 60, reps: 5 }, { load: 70, reps: 2 }];
    expect(warmupPlan({ count: 2, workLoad: 80, saved: [{ load: 50 }, {}], memory })).toHaveLength(2);
    expect(warmupPlan({ count: 0, workLoad: 80, saved: [], memory })).toHaveLength(0);
    const plan = warmupPlan({ count: 1, workLoad: 80, saved: [{ load: 52.5, loadText: "52,5" }], memory });
    expect(plan[0]).toMatchObject({ load: 52.5, loadText: "52,5", suggestLoad: 45 });
  });

  it("niente coach e niente memoria: nessuna riga (si aggiunge col pulsante)", () => {
    expect(warmupPlan({ count: 0, workLoad: 80, memory: [] })).toHaveLength(0);
  });
});
