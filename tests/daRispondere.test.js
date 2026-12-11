// «Da rispondere» del coach: le serie aggiunte in seduta mostrano carico, ripetizioni e stato (difetto trovato da Nave 7/12).
import { describe, expect, it, vi } from "vitest";

const today = new Date().toISOString().slice(0, 10);
const TABLES = {
  meal_logs: [],
  coach_reviews: [],
  workout_logs: [{ id: "w1", performed_on: today, session_name: "Lower 1", status: "done", notes: "" }],
  set_logs: [
    { id: "s1", workout_id: "w1", exercise_name: "Leg-curl sdraiata", set_index: 3, note: "", extra: true, kind: "work", load: 37.5, reps: 8, done_at: `${today}T15:00:00Z` },
    { id: "s2", workout_id: "w1", exercise_name: "Leg-curl sdraiata", set_index: 4, note: "", extra: true, kind: "warmup", load: 20, reps: 12, done_at: null },
  ],
};

// Finto PostgREST: restituisce solo le colonne chieste nella select, come il server vero.
vi.mock("../src/lib/supabase.js", () => {
  const from = table => {
    let cols = null;
    const q = {
      select: c => { cols = c.split(",").map(s => s.trim()); return q; },
      eq: () => q, neq: () => q, gte: () => q, in: () => q, or: () => q,
      then: (ok, ko) => Promise.resolve({ data: TABLES[table].map(r => Object.fromEntries(cols.map(k => [k, r[k]]))), error: null }).then(ok, ko),
    };
    return q;
  };
  return { supabase: { from } };
});

describe("Da rispondere: serie aggiunte", () => {
  it("una serie in più completata mostra kg × ripetizioni, una lasciata a metà dice non completata", async () => {
    const { loadToAnswer } = await import("../src/features/coach/ToAnswer.jsx");
    const items = await loadToAnswer("a1", "c1");
    const done = items.find(i => i.id === "s1");
    const open = items.find(i => i.id === "s2");
    expect(done.title).toBe("Leg-curl sdraiata · serie in più allenante");
    expect(done.body).toBe("Aggiunta in seduta: 37,5 kg × 8");
    expect(open.title).toBe("Leg-curl sdraiata · serie in più di riscaldamento");
    expect(open.body).toBe("Aggiunta in seduta: 20 kg × 12, non completata");
  });
});
