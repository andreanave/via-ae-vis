import { describe, expect, it } from "vitest";
import { tomorrowSupplements } from "../src/lib/tomorrowSupplements.js";

// Mercoledì 23/12/2026 (allenamento) e giovedì 24/12 (riposo).
const base = { today: "2026-12-23", tomorrow: "2026-12-24", todayType: { training: true }, tomorrowType: { training: false } };
const dose = (qty, unit = "capsule") => ({ qty, unit });
const plan = supplements => ({ startDate: "2026-12-23", dayTypes: [{ key: "A", training: true, meals: [] }], supplements });

describe("integrazione di domani", () => {
  it("giorni alterni: domani non c'è, dopodomani torna", () => {
    const content = plan([{ name: "Vitamina D3", dose: dose(1), schedule: "alternate" }, { name: "Omega 3", dose: dose(2) }]);
    const r = tomorrowSupplements({ content, ...base });
    expect(r.rows.map(x => [x.name, x.change])).toEqual([["Omega 3", null]]);
    expect(r).toMatchObject({ dropped: ["Vitamina D3"], same: false });
    const next = tomorrowSupplements({ content, ...base, today: "2026-12-24", tomorrow: "2026-12-25" });
    expect(next.rows.find(x => x.name === "Vitamina D3").change).toBe("new");
  });
  it("giorni della settimana scelti dal coach", () => {
    const r = tomorrowSupplements({ content: plan([{ name: "Ferro", dose: dose(1), schedule: "weekdays", weekdays: [4] }]), ...base });
    expect(r.rows).toEqual([expect.objectContaining({ name: "Ferro", change: "new" })]);
  });
  it("quelli dell'allenamento seguono il tipo di giorno", () => {
    const content = plan([{ name: "Maltodestrine", dose: dose(30, "g"), moment: "Intra workout" }]);
    expect(tomorrowSupplements({ content, ...base })).toMatchObject({ rows: [], dropped: ["Maltodestrine"], same: false });
    expect(tomorrowSupplements({ content, ...base, todayType: base.tomorrowType, tomorrowType: base.todayType }).rows[0]).toMatchObject({ change: "new", workout: true });
  });
  it("uguale a oggi: lo dice", () => {
    expect(tomorrowSupplements({ content: plan([{ name: "Omega 3", dose: dose(2) }]), ...base }).same).toBe(true);
    expect(tomorrowSupplements({ content: plan([]), ...base })).toEqual({ rows: [], dropped: [], same: true });
  });
});
