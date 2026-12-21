import { describe, expect, it } from "vitest";
import { addNote, cellOf, dayFields, dayProgress, notesOf, removeNote, replaceNote, setValue, shortValue } from "../src/lib/dayReport.js";
import { FIELD_BY_KEY } from "../src/lib/checkinFields.js";

const config = { morning: ["weight", "sleep_hours"], evening: ["steps", "nutrition_notes"], weekly: [], weekday: 0 };

describe("report a raccolta", () => {
  it("con Bristol non chiede anche le evacuazioni al giorno", () => {
    const keys = dayFields({ morning: ["bristol"], evening: ["bowel_frequency", "steps"] }).map(f => f.key);
    expect(keys).toEqual(["bristol", "steps"]);
  });
  it("ogni voce si salva nella riga del suo momento", () => {
    expect(dayFields(config).map(f => [f.key, f.moment])).toEqual([
      ["weight", "morning"], ["sleep_hours", "morning"], ["steps", "evening"], ["nutrition_notes", "evening"],
    ]);
  });
  it("le note si aggiungono, si modificano e restano leggibili come testo, senza orari", () => {
    let c = addNote(null, "Ho sgarrato con una pizza", "13:05");
    c = addNote(c, "Mal di pancia", "18:40");
    expect(notesOf(c)).toHaveLength(2);
    // Nave 19/12: il testo resta senza orari (l'ora rimane solo nel registro interno).
    expect(c.v).toBe("Ho sgarrato con una pizza\nMal di pancia");
    expect(removeNote(c, 0).v).toBe("Mal di pancia");
    expect(replaceNote(c, 1, "Mal di pancia leggero").v).toBe("Ho sgarrato con una pizza\nMal di pancia leggero");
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
    // Le note sono facoltative: contano solo peso, sonno e passi.
    expect(dayProgress(config, rows)).toEqual({ answered: 2, total: 3, pct: 67, done: false });
    expect(dayProgress(config, rows, "morning")).toMatchObject({ answered: 1, total: 2 });
  });
  it("attività non sportiva e disturbi gastrointestinali vuoti: fine giornata completa (revisione 6/12)", () => {
    const cfg = { morning: ["weight"], evening: ["steps", "stress", "neat", "gi_issues"], weekly: [] };
    const rows = [{ moment: "evening", values: { steps: { v: 8000 }, stress: { v: 4 } } }];
    expect(dayProgress(cfg, rows, "evening")).toMatchObject({ done: true, total: 2 });
    expect(dayFields(cfg).filter(f => f.optional).map(f => f.key)).toEqual(["neat", "gi_issues"]);
  });
  it("testo breve dei valori", () => {
    expect(shortValue(FIELD_BY_KEY.sleep_hours, { v: 7.5 })).toBe("7 h 30 min");
    expect(shortValue(FIELD_BY_KEY.nutrition_notes, addNote(null, "x", "10:00"))).toBe("1 nota");
    expect(shortValue(FIELD_BY_KEY.weight, null)).toBeNull();
  });
});

import { withWorkouts } from "../src/lib/checkinMath.js";
import { planForDay } from "../src/lib/trainingRotation.js";

describe("sedute nel report", () => {
  it("conta le sedute fatte per giorno senza toccare le altre voci", () => {
    const rows = [{ day: "2026-12-05", moment: "evening", values: { steps: { v: 8000 } } }];
    const out = withWorkouts(rows, [
      { performed_on: "2026-12-05", status: "done" }, { performed_on: "2026-12-05", status: "done" },
      { performed_on: "2026-12-04", status: "done" }, { performed_on: "2026-12-04", status: "skipped" },
    ]);
    expect(out.find(r => r.day === "2026-12-05").values).toEqual({ steps: { v: 8000 }, workouts_done: { v: 2, source: "training", names: ["Seduta", "Seduta"] } });
    expect(out.find(r => r.day === "2026-12-04").values.workouts_done.v).toBe(1);
  });
  it("due sedute nello stesso giorno: tutte e due nella giornata", () => {
    const program = { id: "p", training_weekdays: [] };
    const sessions = [{ id: "a", name: "A", position: 0 }, { id: "b", name: "B", position: 1 }];
    const logs = [
      { id: "1", program_id: "p", session_id: "a", session_name: "A", performed_on: "2026-12-05", status: "done", finished_at: "2026-12-05T09:00:00Z" },
      { id: "2", program_id: "p", session_id: "b", session_name: "B", performed_on: "2026-12-05", status: "done", finished_at: "2026-12-05T18:00:00Z" },
    ];
    const p = planForDay({ day: "2026-12-05", program, sessions, logs, overrides: [] });
    expect(p.kind).toBe("done");
    expect(p.workout.session_name).toBe("B");
    expect(p.workouts.map(w => w.session_name)).toEqual(["A", "B"]);
  });
});

describe("sedute per nome nel settimanale (Nave 21/12)", () => {
  it("porta i nomi delle sedute e segna i bonus", () => {
    const out = withWorkouts([], [
      { performed_on: "2026-12-14", status: "done", session_name: "Upper 1" },
      { performed_on: "2026-12-16", status: "done", session_name: "Lower 1" },
      { performed_on: "2026-12-16", status: "done", session_name: "Braccia", bonus: true },
    ]);
    expect(out.find(r => r.day === "2026-12-14").values.workouts_done.names).toEqual(["Upper 1"]);
    expect(out.find(r => r.day === "2026-12-16").values.workouts_done).toMatchObject({ v: 2, names: ["Lower 1", "Braccia (bonus)"] });
  });
});
