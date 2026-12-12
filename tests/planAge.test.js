// Nave 11/12: età del piano alimentare e della scheda (esercizi) mostrata al coach.
import { describe, expect, it } from "vitest";
import { ageLine, ageOf, dietSince, programSince } from "../src/lib/planAge.js";

describe("età di dieta e scheda", () => {
  it("il piano vale dalla data 'dal' se è già arrivata, altrimenti dall'attivazione", () => {
    expect(dietSince({ valid_from: "2026-10-30", activated_at: "2026-11-02T10:00:00Z" }, "2026-12-11")).toBe("2026-10-30");
    expect(dietSince({ valid_from: "2026-12-20", activated_at: "2026-12-01T10:00:00Z" }, "2026-12-11")).toBe("2026-12-01");
    expect(dietSince({ valid_from: null, activated_at: null, created_at: "2026-11-27T10:00:00Z" }, "2026-12-11")).toBe("2026-11-27");
    expect(dietSince(null)).toBeNull();
  });

  it("la scheda conta dall'ultimo cambio di esercizi", () => {
    expect(programSince({ exercises_changed_at: "2026-11-20T09:00:00Z", starts_on: "2026-11-01" })).toBe("2026-11-20");
    expect(programSince({ exercises_changed_at: null, starts_on: "2026-11-01" })).toBe("2026-11-01");
  });

  it("settimane intere, giorni sotto la settimana", () => {
    expect(ageOf("2026-10-30", "2026-12-11")).toMatchObject({ days: 42, weeks: 6, short: "6 sett.", long: "da 6 settimane" });
    expect(ageOf("2026-12-03", "2026-12-11")).toMatchObject({ weeks: 1, long: "da 1 settimana" });
    expect(ageOf("2026-12-08", "2026-12-11")).toMatchObject({ days: 3, short: "3 g", long: "da 3 giorni" });
    expect(ageOf("2026-12-11", "2026-12-11").long).toBe("da oggi");
    expect(ageOf(null)).toBeNull();
  });

  it("riga breve dell'elenco solo con quello che c'è", () => {
    const diet = ageOf("2026-10-30", "2026-12-11");
    const program = ageOf("2026-11-20", "2026-12-11");
    expect(ageLine({ diet, program })).toBe("Dieta 6 sett. · Esercizi 3 sett.");
    expect(ageLine({ diet: null, program })).toBe("Esercizi 3 sett.");
    expect(ageLine(undefined)).toBe("");
  });
});
