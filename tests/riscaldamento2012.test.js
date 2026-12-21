import { describe, expect, it } from "vitest";
import { lastWarmupCount, warmupPlan } from "../src/lib/warmup.js";

const ex = { id: "se-1", name: "Panca piana" };

describe("riscaldamento calcolato, senza niente da scrivere (Nave 21/12)", () => {
  it("le righe chieste dal coach, con i carichi calcolati dalla prima serie", () => {
    const plan = warmupPlan({ count: 3, workLoad: 100 });
    expect(plan.map(r => [r.k, r.load, r.reps])).toEqual([[0, 50, 8], [1, 70, 4], [2, 90, 2]]);
  });

  it("se il carico allenante cambia, cambiano anche i carichi del riscaldamento", () => {
    expect(warmupPlan({ count: 1, workLoad: 60 })[0].load).toBe(42.5);
    expect(warmupPlan({ count: 1, workLoad: 80 })[0].load).toBe(55);
  });

  it("ricorda quante serie aveva fatto l'ultima volta, anche per nome", () => {
    const workouts = [
      { id: "w1", performed_on: "2026-12-10", warmups: { "se-1": [{ name: "Panca piana" }] } },
      { id: "w2", performed_on: "2026-12-15", warmups: { "b-panca": [{ name: "panca piana " }, { name: "Panca piana" }, { name: "Panca piana" }] } },
    ];
    const last = lastWarmupCount({ exercise: ex, workouts, excludeWorkoutId: "oggi" });
    expect(last).toBe(3);
    expect(warmupPlan({ count: 2, workLoad: 80, last })).toHaveLength(3);
  });

  it("le righe di oggi decidono quante sono, ma mai meno di quelle del coach", () => {
    expect(warmupPlan({ count: 2, workLoad: 80, saved: [{}], last: 3 })).toHaveLength(2);
    expect(warmupPlan({ count: 0, workLoad: 80, saved: [], last: 3 })).toHaveLength(0);
    expect(warmupPlan({ count: 0, workLoad: 80, saved: [{}, {}, {}] })).toHaveLength(3);
  });

  it("niente coach e niente memoria: nessuna riga (si aggiunge col pulsante)", () => {
    expect(warmupPlan({ count: 0, workLoad: 80 })).toHaveLength(0);
  });
});
