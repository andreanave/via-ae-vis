// Tema natalizio: solo dal 24 dicembre 2026 al 7 gennaio 2027, spegnibile, con una nevicata al giorno.
import { describe, expect, it } from "vitest";
import { takeSnowfall, winterOn, winterSeason } from "../src/lib/winter.js";

const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

describe("tema natalizio", () => {
  it("vale solo nel periodo, compresi il primo e l'ultimo giorno", () => {
    expect(winterSeason(new Date(2026, 11, 23, 23, 59))).toBe(false);
    expect(winterSeason(new Date(2026, 11, 24, 0, 0))).toBe(true);
    expect(winterSeason(new Date(2027, 0, 7, 23, 59))).toBe(true);
    expect(winterSeason(new Date(2027, 0, 8, 0, 0))).toBe(false);
    expect(winterSeason(new Date(2027, 11, 25))).toBe(false);
  });
  it("chi lo spegne non lo vede", () => {
    const day = new Date(2026, 11, 25);
    expect(winterOn(day, store())).toBe(true);
    expect(winterOn(day, store({ "app.natale": "no" }))).toBe(false);
  });
  it("la nevicata a tutto schermo parte una volta al giorno", () => {
    const s = store();
    expect([takeSnowfall(new Date(2026, 11, 25, 8), s), takeSnowfall(new Date(2026, 11, 25, 20), s), takeSnowfall(new Date(2026, 11, 26, 8), s)]).toEqual([true, false, true]);
  });
});
