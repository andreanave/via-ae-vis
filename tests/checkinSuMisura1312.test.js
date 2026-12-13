// Check-in su misura (Nave 13/12): domande del coach con il loro tipo, obbligatorie per momento, diario del giorno.
import { describe, expect, it } from "vitest";
import { FIELD_BY_KEY, customToField, normalizeConfig } from "../src/lib/checkinFields.js";

describe("domande create dal coach", () => {
  const config = normalizeConfig({
    custom: [
      { key: "c_cardio1", label: "Minuti di cardio", kind: "number", unit: "min", moments: ["evening", "weekly"] },
      { key: "c_sgarro1", label: "Pasto fuori piano?", kind: "yesno", moments: ["evening"] },
      { key: "bad key", label: "x", kind: "text", moments: ["evening"] },
      { key: "c_strano1", label: "x", kind: "foto", moments: ["evening"] },
    ],
    morning: ["weight", "day_notes"],
    evening: ["c_cardio1", "c_sgarro1", "day_notes"],
    weekly: [{ key: "c_cardio1", required: true }, { key: "day_notes" }],
    requiredDaily: { morning: ["weight", "steps"], evening: ["c_sgarro1"] },
  });

  it("tiene solo le domande valide e le aggiunge al catalogo", () => {
    expect(config.custom.map(c => c.key)).toEqual(["c_cardio1", "c_sgarro1"]);
    expect(FIELD_BY_KEY.c_cardio1).toMatchObject({ type: "number", unit: "min", agg: "avg", group: "custom" });
    expect(FIELD_BY_KEY.c_sgarro1).toMatchObject({ type: "choice", options: { yes: "Sì", no: "No" } });
    expect(config.evening).toEqual(["c_cardio1", "c_sgarro1", "day_notes"]);
    expect(config.weekly.map(w => w.key)).toEqual(["c_cardio1", "day_notes"]);
  });

  it("le obbligatorie valgono solo per domande del momento", () => {
    expect(config.requiredDaily).toEqual({ morning: ["weight"], evening: ["c_sgarro1"] });
  });

  it("ogni tipo diventa il campo giusto", () => {
    expect(customToField({ key: "c_a", kind: "duration" })).toMatchObject({ format: "duration", type: "number" });
    expect(customToField({ key: "c_b", kind: "days" })).toMatchObject({ unit: "giorni", agg: "sum" });
    expect(customToField({ key: "c_c", kind: "scale" })).toMatchObject({ type: "scale", min: 1, max: 10 });
    expect(customToField({ key: "c_d", kind: "text" })).toMatchObject({ type: "text", agg: "none" });
  });

  it("il diario del giorno si chiede mattino, sera e nel settimanale", () => {
    expect(FIELD_BY_KEY.day_notes.moments).toEqual(["morning", "evening", "weekly"]);
    expect(config.morning).toContain("day_notes");
  });
});
