import { describe, expect, it } from "vitest";
import { ageFrom, dayStrip, healthFlags, personFacts, scaleAverage, sessionSummary, stripScore, weightSummary } from "../src/lib/athleteDashboard.js";

const T = "2026-12-14";
const e = (day, moment, values) => ({ day, moment, values });

describe("Panoramica dell'atleta (Nave 19/12)", () => {
  it("peso: ultimo valore e differenza con una settimana prima", () => {
    const w = weightSummary([e("2026-12-01", "morning", { weight: { v: 81 } }), e("2026-12-07", "morning", { weight: { v: "80,5" } }),
      e("2026-12-14", "morning", { weight: { v: 80.1 } }), e("2026-12-14", "evening", { weight: { v: 99 } })], T);
    expect(w.last.value).toBe(80.1);
    expect(w.diff).toBe(-0.4);
    expect(w.series).toHaveLength(3);
  });
  it("peso: nessuna pesata", () => {
    expect(weightSummary([], T)).toEqual({ series: [], last: null, diff: null });
  });
  it("sedute nella settimana e nelle 4 settimane, saltate a parte", () => {
    const s = sessionSummary([{ performed_on: "2026-12-13", status: "done" }, { performed_on: "2026-12-10", status: "skipped" },
      { performed_on: "2026-11-20", status: "done" }, { performed_on: "2026-12-15", status: "done" }], T);
    expect(s).toMatchObject({ week: 1, month: 2, skipped: 1 });
    expect(s.last.performed_on).toBe("2026-12-13");
  });
  it("le medie ignorano i giorni senza quella voce", () => {
    const a = scaleAverage([e("2026-12-14", "morning", { energy: { v: 8 } }), e("2026-12-14", "evening", { steps: { v: 9000 } }), e("2026-12-13", "morning", { energy: { v: 7 } })], "energy", T);
    expect(a).toEqual({ value: 7.5, count: 2 });
  });
  it("striscia di 14 giorni con mattino, sera e seduta", () => {
    const strip = dayStrip([e(T, "morning", { weight: { v: 80 } }), e(T, "evening", {})], [{ performed_on: "2026-12-13", status: "skipped" }], T);
    expect(strip).toHaveLength(14);
    expect(strip.at(-1)).toEqual({ day: T, morning: true, evening: false, workout: null });
    expect(strip.at(-2).workout).toBe("skipped");
    expect(stripScore(strip)).toBe(1);
  });
  it("chi è: età, obiettivo e cose da tenere d'occhio", () => {
    expect(ageFrom("1993-12-15", T)).toBe(32);
    expect(ageFrom("1993-12-14", T)).toBe(33);
    const f = personFacts({ birth_date: "1993-05-14", goal: "Ricomposizione", where: ["Palestra", "Casa"], height: "178" }, T);
    expect(f.map(x => x.value)).toEqual(["33 anni", "178 cm", "Ricomposizione", "Palestra, Casa"]);
    expect(healthFlags({ injuries: "Spalla sinistra", conditions: "no", medicines: "Nessuno", lactose: "yes" }).map(x => x.key)).toEqual(["injuries", "lactose"]);
  });
});

import { weekNotes } from "../src/lib/athleteDashboard.js";
describe("Note della settimana", () => {
  it("solo voci di testo degli ultimi 7 giorni, dalla più recente", () => {
    const F = { day_notes: { label: "Com'è andata oggi", type: "text" }, sleep_notes: { label: "Note sul sonno", type: "text" }, energy: { label: "Energia", type: "scale" } };
    const n = weekNotes([
      { day: "2026-12-14", moment: "morning", values: { sleep_notes: { v: "svegliato due volte" }, energy: { v: 7 } } },
      { day: "2026-12-14", moment: "evening", values: { day_notes: { v: "cena fuori" } } },
      { day: "2026-12-13", moment: "evening", values: { day_notes: { v: "  " } } },
      { day: "2026-12-01", moment: "evening", values: { day_notes: { v: "vecchia" } } },
    ], F, "2026-12-14");
    expect(n.map(x => x.text)).toEqual(["cena fuori", "svegliato due volte"]);
  });
});
