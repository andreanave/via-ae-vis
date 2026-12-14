// RIR a trattini = un numero per serie (Nave 13/12: «rir 0-0 = rir 0 della prima serie e rir 0 della seconda»).
import { describe, expect, it } from "vitest";
import { rirForSet, rirParts, setTarget } from "../src/lib/trainingRotation.js";

describe("RIR per serie", () => {
  it("divide i numeri serie per serie, l'ultimo vale per le serie in più", () => {
    expect(rirParts("1-1-0")).toEqual(["1", "1", "0"]);
    expect([0, 1, 2].map(i => rirForSet("1-1-0", i))).toEqual(["1", "1", "0"]);
    expect([0, 1, 2].map(i => rirForSet("1-0", i))).toEqual(["1", "0", "0"]);
    expect(rirForSet("2", 3)).toBe("2");
    expect(rirForSet("RPE 9", 0)).toBe("RPE 9");
    expect(rirForSet("", 0)).toBe("");
  });
  it("nella seduta ogni serie ha il suo RIR", () => {
    const ex = { sets: 2, reps: "7-10", rir: "0-0", set_details: [] };
    expect([0, 1].map(i => setTarget(ex, i).rir)).toEqual(["0", "0"]);
    const ex3 = { sets: 3, reps: "7-10", rir: "1-1-0", set_details: [] };
    expect([0, 1, 2].map(i => setTarget(ex3, i).rir)).toEqual(["1", "1", "0"]);
  });
  it("con più righe il RIR della riga conta le serie della riga", () => {
    const ex = { sets: 3, rir: "1-0", set_details: [
      { row: 0, reps: "7-10", rir: "1-0" }, { row: 0, reps: "7-10", rir: "1-0" }, { row: 1, reps: "12-15", rir: "0" }] };
    expect([0, 1, 2].map(i => setTarget(ex, i).rir)).toEqual(["1", "0", "0"]);
  });
  it("un RIR lungo quanto tutte le serie vale per l'esercizio intero", () => {
    const ex = { sets: 2, rir: "1-0", set_details: [{ row: 0, reps: "5-7", rir: "1-0" }, { row: 1, reps: "8-10", rir: "1-0" }] };
    expect([0, 1].map(i => setTarget(ex, i).rir)).toEqual(["1", "0"]);
  });
});

import { dueWeekEnd } from "../src/lib/checkinMath.js";
describe("check settimanale da chiedere", () => {
  // Settimana che finisce la domenica (weekday 0). 13/12/2026 è domenica.
  it("la domenica sera chiede la settimana in corso, prima delle 17 ancora la scorsa", () => {
    expect(dueWeekEnd("2026-12-13", 0, 18)).toBe("2026-12-13");
    expect(dueWeekEnd("2026-12-13", 0, 10)).toBe("2026-12-06");
  });
  it("dal lunedì resta la settimana appena finita", () => {
    expect(dueWeekEnd("2026-12-14", 0, 7)).toBe("2026-12-13");
    expect(dueWeekEnd("2026-12-17", 0, 20)).toBe("2026-12-13");
  });
});
