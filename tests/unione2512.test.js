import { describe, expect, it } from "vitest";
import { READ_RPCS } from "../src/lib/supabase.js";
import { toSessions } from "../src/lib/programImport.js";

describe("Unione del 25/12", () => {
  it("scheda da foto: un esercizio archiviato non si propone come «forse c'è già»", () => {
    const program = { name: "X", sessions: [{ name: "A", exercises: [{ name: "Panca piana", rows: [] }] }] };
    const ex = { id: "e1", name: "Panca piana con manubri", muscle_group: "Pettorali" };
    const similar = catalog => toSessions(program, catalog, () => ({ id: "r1" })).missing[0].similar.map(e => e.id);
    expect(similar([ex])).toEqual(["e1"]);
    expect(similar([{ ...ex, archived_at: "2026-12-25" }])).toEqual([]);
  });
  it("in assistenza il master vede chi usa ogni esercizio, ma non può unirli", () => {
    expect(READ_RPCS.has("exercise_usage")).toBe(true);
    expect(READ_RPCS.has("merge_exercises")).toBe(false);
  });
});
