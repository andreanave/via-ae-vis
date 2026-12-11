// Comunicati (chi l'ha letto, a chi va), fissati dal coach, segni dei cambi sui grafici, confronto tra settimane.
import { describe, expect, it } from "vitest";
import { pinnedByCoach, readCounts, readLabel, recipients } from "../src/lib/announcements.js";
import { changeLabel, placeChanges } from "../src/lib/planChanges.js";
import { compareWeeks, diffLabel } from "../src/lib/weekCompare.js";
import { FIELD_BY_KEY } from "../src/lib/checkinFields.js";

describe("comunicati", () => {
  it("conta chi l'ha letto e chi no", () => {
    const [a] = readCounts([{ id: "x" }], [
      { announcement_id: "x", care_link_id: "l1", read_at: "2026-12-11T10:00:00Z" },
      { announcement_id: "x", care_link_id: "l2", read_at: null },
      { announcement_id: "y", care_link_id: "l3", read_at: null },
    ]);
    expect(a.total).toBe(2);
    expect(a.read.map(r => r.linkId)).toEqual(["l1"]);
    expect(readLabel(a)).toBe("Letto da 1 su 2");
    expect(readLabel({ total: 2, read: [] })).toBe("Non ancora letto");
    expect(readLabel({ total: 3, read: [1, 2, 3] })).toBe("Letto da tutti e 3");
  });

  it("a chi va: tutti, un gruppo (solo atleti ancora seguiti) o scelti a mano", () => {
    const links = [{ linkId: "l1" }, { linkId: "l2" }];
    const groups = [{ id: "g", links: ["l2", "vecchio"] }];
    expect(recipients({ kind: "all" }, links, groups)).toBeNull();
    expect(recipients({ kind: "group", id: "g" }, links, groups)).toEqual(["l2"]);
    expect(recipients({ kind: "pick", ids: ["l1", "l1"] }, links, groups)).toEqual(["l1"]);
  });

  it("in Home solo i messaggi fissati dal coach, non quelli che l'atleta ha fissato per sé", () => {
    const links = [{ id: "l1", professional_id: "c" }];
    const out = pinnedByCoach([
      { id: 1, care_link_id: "l1", pinned_at: "2026-12-10", pinned_by: "c" },
      { id: 2, care_link_id: "l1", pinned_at: "2026-12-11", pinned_by: "atleta" },
      { id: 3, care_link_id: "l1", pinned_at: "2026-12-11", pinned_by: "c" },
    ], links);
    expect(out.map(m => m.id)).toEqual([3, 1]);
  });
});

describe("segni dei cambi sui grafici", () => {
  const rows = ["2026-11-22", "2026-11-29", "2026-12-06"].map(weekEnd => ({ weekEnd }));
  it("mette ogni cambio fra i punti settimanali giusti e unisce quelli dello stesso giorno", () => {
    const marks = placeChanges([
      { area: "training", kind: "new", title: "Upper/Lower", changed_on: "2026-11-29" },
      { area: "nutrition", kind: "new", title: "Dieta v2", changed_on: "2026-12-02" },
      { area: "training", kind: "exercises", title: "Upper/Lower", changed_on: "2026-12-02" },
      { area: "training", kind: "exercises", title: "Altra", changed_on: "2026-12-02" },
      { area: "nutrition", kind: "new", changed_on: "2026-10-01" },
    ], rows);
    expect(marks).toHaveLength(3);
    expect(marks[0]).toMatchObject({ area: "training", day: "2026-11-29", pos: 1 });
    expect(marks[1].area).toBe("nutrition");
    expect(marks[1].pos).toBeCloseTo(1 + 3 / 7);
    expect(marks[2].items).toHaveLength(2);
  });
  it("etichette leggibili", () => {
    expect(changeLabel({ area: "nutrition", kind: "new", title: "Dieta v2" })).toBe("Dieta nuova · Dieta v2");
    expect(changeLabel({ area: "training", kind: "exercises", title: "" })).toBe("Scheda: esercizi cambiati");
  });
});

describe("confronto tra due settimane", () => {
  it("usa i valori confermati, calcola la differenza e affianca i testi", () => {
    const byDay = {
      "2026-12-08": { morning: { values: { weight: { v: 80.4 } } } },
      "2026-12-09": { morning: { values: { weight: { v: 80.0 } } } },
    };
    const weeklies = [
      { week_end: "2026-12-06", status: "confirmed", snapshot: { weight: { value: 81, origin: "computed", count: 5 } }, answers: { nutrition_notes: "Fame la sera" } },
      { week_end: "2026-12-13", status: "draft", answers: {} },
    ];
    const r = compareWeeks({ keys: ["weight", "nutrition_notes"], byDay, weeklies, a: "2026-12-06", b: "2026-12-13" });
    expect(r.numeric[0].a.value).toBe(81);
    expect(r.numeric[0].b.value).toBeCloseTo(80.2);
    expect(r.numeric[0].diff).toBeCloseTo(-0.8);
    expect(diffLabel(r.numeric[0].diff, FIELD_BY_KEY.weight)).toBe("−0,8");
    expect(r.texts[0]).toMatchObject({ a: "Fame la sera", b: null });
    expect(r.status).toEqual({ a: "confirmed", b: "draft" });
    expect(diffLabel(0, FIELD_BY_KEY.weight)).toBe("=");
    expect(diffLabel(2, FIELD_BY_KEY.steps)).toBe("+2");
  });
});
