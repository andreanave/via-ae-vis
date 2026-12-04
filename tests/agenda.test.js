import { describe, expect, it } from "vitest";
import { occurrences, postponeOptions } from "../src/lib/agenda.js";

const base = { status: "scheduled", series_id: null, original_start: null, repeat: null };
describe("agenda", () => {
  it("espande una serie settimanale e applica le eccezioni", () => {
    const rows = [
      { ...base, id: "s", title: "Check", starts_at: "2026-12-07T16:00:00Z", repeat: "weekly" },
      { ...base, id: "x1", title: "Check", starts_at: "2026-12-15T17:00:00Z", series_id: "s", original_start: "2026-12-14T16:00:00Z" },
      { ...base, id: "x2", title: "Check", starts_at: "2026-12-21T16:00:00Z", series_id: "s", original_start: "2026-12-21T16:00:00Z", status: "cancelled" },
      { ...base, id: "u", title: "Una volta", starts_at: "2026-12-10T09:00:00Z" },
      { ...base, id: "c", title: "Annullato", starts_at: "2026-12-11T09:00:00Z", status: "cancelled" },
    ];
    const list = occurrences(rows, "2026-12-01T00:00:00Z", "2026-12-31T23:00:00Z");
    expect(list.map(o => `${o.id}@${o.start.slice(5, 10)}`)).toEqual(["s@12-07", "u@12-10", "x1@12-15", "s@12-28"]);
    expect(list[2].seriesId).toBe("s");
  });
  it("rispetta la fine della serie e le serie ogni due settimane", () => {
    const rows = [{ ...base, id: "b", title: "B", starts_at: "2026-12-01T10:00:00Z", repeat: "biweekly", repeat_until: "2026-12-20" }];
    expect(occurrences(rows, "2026-12-01T00:00:00Z", "2027-01-31T00:00:00Z").map(o => o.start.slice(5, 10))).toEqual(["12-01", "12-15"]);
  });
  it("posticipa a domani, lunedì o tra una settimana", () => {
    expect(postponeOptions("2026-12-04")).toEqual([["Domani", "2026-12-05"], ["Lunedì", "2026-12-07"], ["Tra una settimana", "2026-12-11"]]);
  });
});
