// Revisione ChatGPT 12/12: con lo spazio pieno la serie non risulta salvata se il telefono non l'ha scritta.
import { describe, expect, it } from "vitest";
import { createOutbox } from "../src/lib/trainingOutbox.js";

const memoryStorage = () => {
  const m = new Map();
  let full = false;
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (full) throw new DOMException("QuotaExceededError", "QuotaExceededError"); m.set(k, String(v)); },
    removeItem: k => m.delete(k),
    fill: v => { full = v; },
  };
};

describe("serie con il telefono pieno", () => {
  it("la serie resta in memoria, la coda lo dice e si salva al nuovo tentativo", () => {
    const storage = memoryStorage();
    const ob = createOutbox("a1", storage);
    ob.putWorkout({ id: "w1", status: "in_progress" });
    expect(ob.unsaved()).toBe(false);
    storage.fill(true);
    ob.putSet("w1", { id: "s1", set_index: 0, reps: 8 });
    ob.putWorkout({ id: "w1", status: "done" });
    expect(ob.unsaved()).toBe(true);
    expect(ob.safe("w1")).toBe(false);
    // Lo schermo vede ancora la serie e la chiusura (in memoria), senza fingerle salvate.
    expect(ob.get("w1").sets.s1.reps).toBe(8);
    expect(ob.get("w1").workout.status).toBe("done");
    expect(ob.retrySave()).toBe(false);
    storage.fill(false);
    expect(ob.retrySave()).toBe(true);
    expect(ob.unsaved()).toBe(false);
    const again = createOutbox("a1", storage);
    expect(again.get("w1").sets.s1.reps).toBe(8);
    expect(again.get("w1").workout.status).toBe("done");
  });

  it("una seduta confermata dal server è al sicuro anche se il telefono è pieno", async () => {
    const storage = memoryStorage();
    const ob = createOutbox("a2", storage);
    ob.putWorkout({ id: "w2", status: "in_progress", athlete_id: "a2" });
    ob.putSet("w2", { id: "s2", set_index: 0, reps: 5 });
    storage.fill(true);
    ob.putWorkout({ id: "w2", status: "done" });
    expect(ob.safe("w2")).toBe(false);
    const server = { workout_logs: [], set_logs: [] };
    const client = {
      from: table => ({
        upsert: async rows => { for (const r of [].concat(rows)) server[table].push(r); return { error: null }; },
        delete: () => ({ in: async () => ({ error: null }) }),
        select: () => ({ eq: async (_c, id) => ({ data: server[table].filter(r => (r.id === id || r.workout_id === id)), error: null }) }),
      }),
    };
    const r = await ob.flush(client);
    expect(r.sent).toBe(1);
    expect(ob.safe("w2")).toBe(true);
  });
});
