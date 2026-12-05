import { describe, expect, it } from "vitest";
import { addNote, cellOf, dayFields, dayProgress, notesOf, removeNote, setValue, shortValue } from "../src/lib/dayReport.js";
import { FIELD_BY_KEY } from "../src/lib/checkinFields.js";

const config = { morning: ["weight", "sleep_hours"], evening: ["steps", "nutrition_notes"], weekly: [], weekday: 0 };

describe("report a raccolta", () => {
  it("ogni voce si salva nella riga del suo momento", () => {
    expect(dayFields(config).map(f => [f.key, f.moment])).toEqual([
      ["weight", "morning"], ["sleep_hours", "morning"], ["steps", "evening"], ["nutrition_notes", "evening"],
    ]);
  });
  it("le note si aggiungono con l'ora e restano leggibili come testo", () => {
    let c = addNote(null, "Ho sgarrato con una pizza", "13:05");
    c = addNote(c, "Mal di pancia", "18:40");
    expect(notesOf(c)).toHaveLength(2);
    expect(c.v).toBe("13:05 · Ho sgarrato con una pizza\n18:40 · Mal di pancia");
    expect(removeNote(c, 0).v).toBe("18:40 · Mal di pancia");
    expect(removeNote(removeNote(c, 0), 0)).toBeNull();
  });
  it("una nota vecchia senza registro resta come nota", () => {
    expect(notesOf({ v: "testo" })).toEqual([{ at: null, text: "testo" }]);
  });
  it("i numeri sono un valore solo, togliere svuota", () => {
    expect(setValue(null, 72.4)).toMatchObject({ v: 72.4, source: "manual" });
    expect(setValue({ v: 72 }, "")).toBeNull();
    expect(setValue({ v: 8000, source: "health" }, 9000).edited).toBe(true);
  });
  it("percentuale del giorno e lettura dall'altra riga", () => {
    const rows = [{ moment: "morning", values: { weight: { v: 72 }, steps: { v: 5000 } } }];
    expect(cellOf(rows, "steps", "evening").v).toBe(5000);
    expect(dayProgress(config, rows)).toEqual({ answered: 2, total: 4, pct: 50 });
  });
  it("testo breve dei valori", () => {
    expect(shortValue(FIELD_BY_KEY.sleep_hours, { v: 7.5 })).toBe("7 h 30 min");
    expect(shortValue(FIELD_BY_KEY.nutrition_notes, addNote(null, "x", "10:00"))).toBe("1 nota");
    expect(shortValue(FIELD_BY_KEY.weight, null)).toBeNull();
  });
});
