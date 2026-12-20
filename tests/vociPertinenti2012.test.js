import { describe, expect, it } from "vitest";
import { askedOn, normalizeConfig, registerCustom, FIELD_BY_KEY } from "../src/lib/checkinFields.js";
import { dayFields, dayProgress } from "../src/lib/dayReport.js";
import { trainingOn } from "../src/lib/trainingRotation.js";

// Nave 20/12: nei giorni di riposo il check-out chiedeva il piacere di allenarsi.
const config = { morning: ["weight"], evening: ["steps", "training_enjoyment"], weekly: [], weekday: 0, requiredDaily: {} };
const row = (moment, values) => ({ day: "2026-12-20", moment, values });

describe("voci del check-in solo quando servono", () => {
  it("il piacere di allenarsi si chiede solo nei giorni con la seduta", () => {
    expect(dayFields(config, { training: true }).map(f => f.key)).toContain("training_enjoyment");
    expect(dayFields(config, { training: false }).map(f => f.key)).not.toContain("training_enjoyment");
    // Senza i dati dell'allenamento (ancora in arrivo) si chiede tutto, come prima.
    expect(dayFields(config).map(f => f.key)).toContain("training_enjoyment");
  });
  it("a riposo la fine giornata è fatta senza il piacere di allenarsi", () => {
    const rows = [row("evening", { steps: { v: 8000 } })];
    expect(dayProgress(config, rows, "evening", false).done).toBe(true);
    expect(dayProgress(config, rows, "evening", true).done).toBe(false);
  });
  it("una risposta già data resta visibile anche se il giorno diventa di riposo", () => {
    const rows = [row("evening", { training_enjoyment: { v: 7 } })];
    expect(dayFields(config, { training: false, rows }).map(f => f.key)).toContain("training_enjoyment");
  });
  it("le domande del coach possono valere solo per l'allenamento o solo per il riposo", () => {
    const c = normalizeConfig({ ...config, custom: [
      { key: "c_pump", label: "Pump", kind: "scale", moments: ["evening"], days: "training" },
      { key: "c_walk", label: "Camminata", kind: "yesno", moments: ["evening"], days: "rest" },
      { key: "c_any", label: "Acqua", kind: "number", moments: ["evening"], days: "boh" },
    ], evening: ["c_pump", "c_walk", "c_any"] });
    registerCustom(c.custom);
    expect(c.custom.find(x => x.key === "c_any").days).toBeUndefined();
    expect(dayFields(c, { training: true }).map(f => f.key)).toEqual(expect.arrayContaining(["c_pump", "c_any"]));
    expect(dayFields(c, { training: true }).map(f => f.key)).not.toContain("c_walk");
    expect(dayFields(c, { training: false }).map(f => f.key)).not.toContain("c_pump");
    expect(askedOn(FIELD_BY_KEY.c_walk, false)).toBe(true);
  });
});

describe("giorno con la seduta", () => {
  const program = { training_weekdays: [1, 3, 5], sessions: [{ id: "s1", name: "Upper", exercises: [] }] };
  const base = { program, workouts: [], overrides: [], loading: false };
  it("riposo, seduta prevista, saltata e fatta", () => {
    expect(trainingOn("2026-12-20", base)).toBe(false); // domenica
    expect(trainingOn("2026-12-21", base)).toBe(true); // lunedì
    const skipped = { ...base, workouts: [{ performed_on: "2026-12-21", status: "skipped" }] };
    expect(trainingOn("2026-12-21", skipped)).toBe(false);
    const extra = { ...base, workouts: [{ performed_on: "2026-12-20", status: "done", session_id: "s1" }] };
    expect(trainingOn("2026-12-20", extra)).toBe(true);
  });
  it("senza scheda niente voci sull'allenamento, dati in arrivo = non si sa", () => {
    expect(trainingOn("2026-12-21", { program: null, loading: false })).toBe(false);
    expect(trainingOn("2026-12-21", { program: null, loading: true })).toBeNull();
  });
});
