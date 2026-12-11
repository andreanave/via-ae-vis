// Seduta 7/12 (spunti da Rep Count): serie aggiunte in seduta, durata nello storico.
import { describe, expect, it } from "vitest";
import { previousSets, suggestedSet } from "../src/lib/trainingRotation.js";
import { setTrends } from "../src/lib/workoutTrend.js";
import { createOutbox } from "../src/lib/trainingOutbox.js";
import { durationMin } from "../src/features/training/WorkoutHistory.jsx";

const w = (id, day) => ({ id, program_id: "p", session_id: "s", session_name: "Lower 1", performed_on: day, status: "done", finished_at: `${day}T10:00:00Z` });
const set = (id, workout, i, load, reps, extra = {}) => ({ id, workout_id: workout, session_exercise_id: "e1", exercise_name: "Squat", set_index: i, load, reps, done_at: "x", ...extra });

describe("serie aggiunte in seduta", () => {
  const workouts = [w("w1", "2026-12-01"), w("w2", "2026-12-03")];
  const sets = [
    set("a", "w1", 0, 80, 8), set("b", "w1", 1, 80, 8),
    set("c", "w2", 0, 85, 8), set("d", "w2", 1, 85, 7), set("e", "w2", 2, 40, 12, { extra: true, kind: "warmup" }),
  ];

  it("il riscaldamento aggiunto non diventa la proposta per la volta dopo", () => {
    const prev = previousSets({ exercise: { id: "e1", name: "Squat" }, workouts, sets });
    expect(prev.sets.map(s => s.id)).toEqual(["c", "d"]);
    // Una terza serie in più usa l'ultima allenante, non i 40 kg di riscaldamento.
    expect(suggestedSet(prev, 2)).toEqual({ load: 85, reps: 7 });
  });

  it("verde e rosso dello storico ignorano le serie di riscaldamento", () => {
    const t = setTrends(workouts, sets);
    expect(t.get("c").load).toBe("up");
    expect(t.has("e")).toBe(false);
  });

  it("tipo e 'in più' viaggiano con la serie verso il server", async () => {
    const store = new Map();
    const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
    const outbox = createOutbox("atleta", storage);
    outbox.putWorkout({ id: "w9", athlete_id: "atleta", performed_on: "2026-12-07", status: "in_progress" });
    outbox.putSet("w9", { id: "s9", session_exercise_id: "e1", exercise_name: "Squat", set_index: 3, extra: true, kind: "warmup", loadText: "40" });
    const sent = [];
    const client = { from: table => ({
      upsert: async rows => { sent.push([table, rows]); return { error: null }; },
      delete: () => ({ in: async () => ({ error: null }) }),
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }), then: r => r({ data: [] }) }), in: async () => ({ data: [] }) }),
    }) };
    await outbox.flush(client).catch(() => {});
    const row = sent.find(([t]) => t === "set_logs")?.[1]?.[0];
    expect(row).toMatchObject({ extra: true, kind: "warmup", set_index: 3 });
    expect(row).not.toHaveProperty("loadText");
  });
});

describe("durata della seduta", () => {
  it("minuti tra inizio e fine, niente se manca la fine o se è assurda", () => {
    expect(durationMin({ started_at: "2026-12-07T13:33:00Z", finished_at: "2026-12-07T14:40:00Z" })).toBe(67);
    expect(durationMin({ started_at: "2026-12-07T13:33:00Z", finished_at: null })).toBeNull();
    expect(durationMin({ started_at: "2026-12-07T13:33:00Z", finished_at: "2026-12-07T13:00:00Z" })).toBeNull();
    expect(durationMin({ started_at: "2026-12-06T13:33:00Z", finished_at: "2026-12-07T14:40:00Z" })).toBeNull();
  });
});
