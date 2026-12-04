import { describe, expect, it } from "vitest";
import { parseRepRange, repsOutOfRange, restElapsed, restRemaining, suggestedSet } from "../src/lib/trainingRotation.js";

describe("intervallo di ripetizioni prescritto", () => {
  it("legge numeri singoli e intervalli scritti in modi diversi", () => {
    expect(parseRepRange("10")).toEqual({ min: 10, max: 10 });
    expect(parseRepRange("8-12")).toEqual({ min: 8, max: 12 });
    expect(parseRepRange("8–12")).toEqual({ min: 8, max: 12 });
    expect(parseRepRange(" 8 - 12 ")).toEqual({ min: 8, max: 12 });
    expect(parseRepRange("12/8")).toEqual({ min: 8, max: 12 });
  });

  it("il testo libero non è un intervallo e non genera avvisi", () => {
    for (const t of ["AMRAP", "max", "", null, undefined, "8-12 per lato", "30 s"]) expect(parseRepRange(t)).toBeNull();
    expect(repsOutOfRange(3, "AMRAP")).toBeNull();
  });

  it("con 8-12 segnala 6 e 13, non 8 e 12", () => {
    expect(repsOutOfRange(6, "8-12")).toBe("low");
    expect(repsOutOfRange(13, "8-12")).toBe("high");
    expect(repsOutOfRange(8, "8-12")).toBeNull();
    expect(repsOutOfRange(12, "8-12")).toBeNull();
    expect(repsOutOfRange(null, "8-12")).toBeNull();
    expect(repsOutOfRange(9, "10")).toBe("low");
  });
});

describe("valori proposti dall'ultima seduta", () => {
  const prev = { sets: [{ set_index: 0, load: 80, reps: 10 }, { set_index: 1, load: 82.5, reps: 8 }] };

  it("propone la serie corrispondente", () => {
    expect(suggestedSet(prev, 1)).toEqual({ load: 82.5, reps: 8 });
  });

  it("per una serie in più propone l'ultima fatta", () => {
    expect(suggestedSet(prev, 3)).toEqual({ load: 82.5, reps: 8 });
  });

  it("senza storico non propone nulla, a corpo libero zavorra 0", () => {
    expect(suggestedSet(null, 0)).toEqual({ load: null, reps: null });
    expect(suggestedSet(null, 0, { bodyweight: true })).toEqual({ load: 0, reps: null });
  });
});

describe("timer di recupero", () => {
  it("conto alla rovescia basato sull'orario di fine: dopo 30 s di schermo bloccato mancano 60 s su 90", () => {
    const start = 1_000_000;
    const endsAt = start + 90_000;
    expect(restRemaining(endsAt, start)).toBe(90);
    expect(restRemaining(endsAt, start + 30_000)).toBe(60);
    expect(restRemaining(endsAt, start + 200_000)).toBe(0);
  });

  it("senza recupero prescritto conta in avanti", () => {
    expect(restElapsed(1_000, 46_500)).toBe(45);
    expect(restElapsed(5_000, 1_000)).toBe(0);
  });
});
