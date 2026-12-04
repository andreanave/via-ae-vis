import { describe, expect, it } from "vitest";
import { warmupSets } from "../src/lib/warmup.js";

describe("riscaldamento dal carico allenante", () => {
  it("l'esempio del vocale: 80 kg con due serie → 50×8 e 65×4", () => {
    expect(warmupSets(80, 2).map(s => [s.load, s.reps])).toEqual([[50, 8], [65, 4]]);
  });
  it("arrotonda a 2,5 kg e non scende sotto il bilanciere", () => {
    expect(warmupSets(100, 3).map(s => s.load)).toEqual([45, 65, 82.5]);
    expect(warmupSets(30, 2).map(s => s.load)).toEqual([20, 25]);
  });
  it("niente riscaldamento senza carico o senza serie richieste", () => {
    expect(warmupSets(null, 2)).toEqual([]);
    expect(warmupSets(80, 0)).toEqual([]);
    expect(warmupSets(10, 3).every(s => s.load < 10)).toBe(true);
  });
});
