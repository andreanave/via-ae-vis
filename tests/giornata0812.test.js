// Giro di Nave dell'8/12: integratori a giorni alterni spostabili, orari di oggi, ora vera della seduta,
// ultima schermata, ordine dei riscaldamenti nel registro.
import { describe, expect, it } from "vitest";
import { altKey, supplementsFor, withAlternation } from "../src/lib/fiber/planDay.js";
import { buildDay, withDayTimes } from "../src/lib/dayPlan.js";
import { readLastScreen, writeLastScreen } from "../src/lib/lastScreen.js";
import { setRow } from "../src/lib/trainingOutbox.js";

const d3 = { name: "Vitamina D3", product: "Vitamina D3 + K2 mk7", moment: "Dopo cena", schedule: "alternate", dose: { qty: 1, unit: "capsula" } };
const k2 = { name: "Vitamina K2", product: "Vitamina D3 + K2 mk7", moment: "Dopo pranzo", schedule: "alternate", dose: { qty: 1, unit: "capsula" } };
const content = {
  startDate: "2026-10-19",
  weekPattern: ["A", "A", "A", "A", "A", "A", "A"],
  dayTypes: [{ key: "A", label: "Allenamento", meals: [
    { key: "c", name: "Colazione", groups: [] }, { key: "sp", name: "Spuntino pomeriggio", groups: [] }, { key: "p", name: "Pranzo", groups: [] },
  ] }],
  supplements: [d3, k2, { name: "Creatina", moment: "a colazione", schedule: "daily" }],
};
const on = (iso, times) => supplementsFor(content, new Date(`${iso}T08:00:00`), times).filter(s => s.today).map(s => s.name);

describe("integratori a giorni alterni", () => {
  it("dal piano: lunedì 7/12 no, martedì 8/12 sì (il caso di Nave)", () => {
    expect(on("2026-12-07")).not.toContain("Vitamina D3");
    expect(on("2026-12-08")).toEqual(expect.arrayContaining(["Vitamina D3", "Vitamina K2"]));
  });
  it("'Oggi no' sposta l'alternanza da oggi: D3 e K2 della stessa capsula insieme", () => {
    const times = withAlternation({}, d3, "2026-12-08", false);
    expect(times[altKey(d3)]).toBe("2026-12-07");
    expect(altKey(d3)).toBe(altKey(k2));
    expect(on("2026-12-08", times)).toEqual(["Creatina"]);
    expect(on("2026-12-09", times)).toEqual(expect.arrayContaining(["Vitamina D3", "Vitamina K2"]));
    expect(on("2026-12-10", times)).toEqual(["Creatina"]);
  });
  it("'Prendila oggi' la rimette oggi", () => {
    const times = withAlternation(withAlternation({}, d3, "2026-12-08", false), d3, "2026-12-08", true);
    expect(on("2026-12-08", times)).toContain("Vitamina D3");
  });
});

describe("orari di oggi", () => {
  const date = new Date("2026-12-08T15:00:00");
  it("spuntino alle 11 e pranzo alle 14:45 solo per oggi; lo spuntino con l'orario passato conta come fatto", () => {
    const times = withDayTimes({ "meal:spuntino pomeriggio": "16:30" }, "2026-12-08", { "meal:spuntino pomeriggio": "11:00", "meal:pranzo": "14:45" });
    const items = buildDay({ content, date, times }).items;
    const sp = items.find(i => i.id === "meal:sp");
    expect(sp.time).toBe("11:00");
    expect(sp.done).toBe(true);
    expect(items.find(i => i.id === "meal:p").time).toBe("14:45");
    const tomorrow = buildDay({ content, date: new Date("2026-12-09T09:00:00"), times }).items;
    expect(tomorrow.find(i => i.id === "meal:sp").time).toBe("16:30");
  });
  it("un integratore si sposta solo per oggi", () => {
    const times = withDayTimes({}, "2026-12-08", { "supp:Creatina": "11:15" });
    expect(buildDay({ content, date, times }).items.find(i => i.id === "supplement:Creatina").time).toBe("11:15");
  });
  it("la seduta già iniziata usa la sua ora vera", () => {
    const items = buildDay({ content, date, times: { training: "20:00" }, training: { kind: "done", label: "Upper 1", at: "12:00" } }).items;
    expect(items.find(i => i.id === "training").time).toBe("12:00");
  });
});

describe("ultima schermata", () => {
  const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
  it("si ritrova entro 12 ore, poi si riparte da Oggi", () => {
    const s = mem();
    writeLastScreen("u1", "/alimentazione/pasto/p", 320, 1000, s);
    expect(readLastScreen("u1", 2000, s)).toMatchObject({ path: "/alimentazione/pasto/p", y: 320 });
    expect(readLastScreen("u2", 2000, s)).toBeNull();
    expect(readLastScreen("u1", 1000 + 13 * 3600 * 1000, s)).toBeNull();
  });
});

describe("serie da inviare", () => {
  it("hanno sempre tipo, segno di serie aggiunta e nota", () => {
    expect(setRow({ id: "s", workout_id: "w", set_index: 0, reps: 8, loadText: "80" })).toMatchObject({ extra: false, kind: "work", note: "", exercise_name: "" });
    expect(setRow({ id: "s", workout_id: "w", set_index: 0, extra: true, kind: "warmup", note: null })).toMatchObject({ extra: true, kind: "warmup", note: "" });
    expect(setRow({ id: "s", loadText: "x" })).not.toHaveProperty("loadText");
  });
});
