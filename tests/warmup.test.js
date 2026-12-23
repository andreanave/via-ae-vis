import { describe, expect, it } from "vitest";
import { warmupLadder, warmupSets } from "../src/lib/warmup.js";

describe("riscaldamento dal carico allenante", () => {
  it("una serie: 70% per 8 (Nave 21/12)", () => {
    expect(warmupLadder(100, 1).map(s => [s.load, s.reps])).toEqual([[70, 8]]);
  });
  it("due serie: 60%×8 e 80%×4 (Nave 23/12, la prima non più al 62,5%)", () => {
    expect(warmupLadder(100, 2).map(s => [s.load, s.reps, s.pct])).toEqual([[60, 8, 0.6], [80, 4, 0.8]]);
    expect(warmupSets(80, 2).map(s => [s.load, s.reps])).toEqual([[47.5, 8], [65, 4]]);
  });
  it("tre serie: 50%×8, 70%×4, 90%×2 (Nave 21/12)", () => {
    expect(warmupLadder(100, 3).map(s => [s.load, s.reps])).toEqual([[50, 8], [70, 4], [90, 2]]);
    expect(warmupLadder(80, 3).map(s => s.load)).toEqual([40, 55, 72.5]);
  });
  it("arrotonda a 2,5 kg, sempre sul carico totale e senza minimo da bilanciere (Nave 23/12)", () => {
    expect(warmupSets(30, 2).map(s => s.load)).toEqual([17.5, 25]);
    expect(warmupLadder(20, 1).map(s => s.load)).toEqual([15]);
  });
  it("al massimo 3 serie di riscaldamento (4 e 5 non si usano)", () => {
    expect(warmupLadder(100, 5).map(s => s.load)).toEqual([50, 70, 90]);
  });
  it("senza carico allenante restano le ripetizioni, il carico si calcola appena c'è", () => {
    expect(warmupLadder(null, 3).map(s => [s.load, s.reps])).toEqual([[null, 8], [null, 4], [null, 2]]);
    expect(warmupSets(null, 2)).toEqual([]);
    expect(warmupSets(80, 0)).toEqual([]);
    expect(warmupSets(10, 3).every(s => s.load < 10)).toBe(true);
  });
});
