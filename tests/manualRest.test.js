import { describe, expect, it } from "vitest";
import { manualRestRunning } from "../src/lib/trainingRotation.js";

describe("timer avviato a mano", () => {
  const now = 1_000_000;
  it("un conto alla rovescia manuale in corso non si azzera alla serie", () => {
    expect(manualRestRunning({ free: true, startedAt: now - 30000, endsAt: now + 60000, total: 90 }, now)).toBe(true);
  });
  it("anche il cronometro manuale continua", () => {
    expect(manualRestRunning({ free: true, startedAt: now - 30000 }, now)).toBe(true);
  });
  it("finito il conto alla rovescia manuale, la serie fa partire il recupero", () => {
    expect(manualRestRunning({ free: true, startedAt: now - 90000, endsAt: now - 1000, total: 89 }, now)).toBe(false);
  });
  it("il recupero partito da una serie viene sostituito come prima", () => {
    expect(manualRestRunning({ startedAt: now - 10000, endsAt: now + 80000, setKey: "a:0" }, now)).toBe(false);
    expect(manualRestRunning(null, now)).toBe(false);
  });
});
