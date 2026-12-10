// Orari diversi dal solito (Nave 10/12): sabato al mattino, weekend, turni di lavoro, periodi.
import { describe, expect, it } from "vitest";
import {
  rotationShiftFor, shiftIdFor, usualTimesFor, variantLabelFor, variantsForDay, variantsOf, whenText,
  withRotation, withShiftPick, withVariant, withoutVariant,
} from "../src/lib/dayVariants.js";
import { buildDay, mealTime, timesForDay, withDayTimes } from "../src/lib/dayPlan.js";

// 12/12/2026 è un sabato, 14/12 un lunedì.
const SAT = "2026-12-12", SUN = "2026-12-13", MON = "2026-12-14", MON2 = "2026-12-21", MON3 = "2026-12-28";
const base = { training: "18:30", "meal:pre-workout": "17:45", "meal:pranzo": "13:00" };
const saturday = { id: "v1", kind: "days", name: "Sabato mattina", days: [6], times: { training: "09:00", "meal:pre-workout": "08:15" } };

describe("varianti per giorni della settimana", () => {
  it("il sabato valgono gli orari del sabato, gli altri giorni quelli di sempre", () => {
    const t = withVariant(base, saturday);
    expect(timesForDay(t, SAT)).toMatchObject({ training: "09:00", "meal:pre-workout": "08:15", "meal:pranzo": "13:00" });
    expect(timesForDay(t, MON)).toMatchObject({ training: "18:30", "meal:pre-workout": "17:45" });
    expect(variantLabelFor(t, SAT)).toBe("Sabato mattina");
    expect(variantLabelFor(t, MON)).toBe("");
  });

  it("la variante tiene solo gli orari diversi dal solito", () => {
    const t = withVariant(base, { ...saturday, times: { training: "09:00", "meal:pranzo": "13:00" } });
    expect(variantsOf(t)[0].times).toEqual({ training: "09:00" });
  });

  it("spostare un orario solo per un giorno vale sopra la variante", () => {
    let t = withVariant(base, saturday);
    t = withDayTimes(t, SAT, { training: "10:30", "meal:pre-workout": "08:15" });
    // il pre-workout è già quello del sabato: non si scrive come spostamento
    expect(t[`day:${SAT}`]).toEqual({ training: "10:30" });
    expect(timesForDay(t, SAT)).toMatchObject({ training: "10:30", "meal:pre-workout": "08:15" });
  });

  it("la giornata costruita il sabato usa gli orari del sabato", () => {
    const content = { dayTypes: [{ key: "A", meals: [{ key: "pre", name: "Pre-workout", groups: [] }, { key: "pr", name: "Pranzo", groups: [] }] }] };
    const t = withVariant(base, saturday);
    const day = buildDay({ content, date: new Date(`${SAT}T07:00:00`), times: t, training: { kind: "today", title: "Upper" } });
    expect(day.items.find(i => i.kind === "meal" && /pre/i.test(i.title))?.time).toBe("08:15");
  });

  it("weekend e descrizioni", () => {
    expect(whenText({ kind: "days", days: [6, 0] })).toBe("nel weekend");
    expect(whenText({ kind: "days", days: [6] })).toBe("ogni sabato");
    expect(whenText({ kind: "shift", days: [] })).toBe("quando fai questo turno, dal lunedì al venerdì");
    const t = withVariant(base, { kind: "days", name: "Weekend", days: [6, 0], times: { "meal:pranzo": "14:00" } });
    expect(timesForDay(t, SUN)["meal:pranzo"]).toBe("14:00");
  });
});

describe("turni di lavoro", () => {
  const morning = { id: "m", kind: "shift", name: "Mattina", days: [], times: { training: "17:00" } };
  const evening = { id: "p", kind: "shift", name: "Pomeriggio", days: [], times: { training: "09:00", "meal:pranzo": "11:45" } };
  const withShifts = () => withRotation(withVariant(withVariant(base, morning), evening), { start: MON, cycle: ["m", "p"] });

  it("la rotazione va a settimane e ricomincia", () => {
    const t = withShifts();
    expect(shiftIdFor(t, MON)).toBe("m");
    expect(shiftIdFor(t, "2026-12-18")).toBe("m");
    expect(shiftIdFor(t, MON2)).toBe("p");
    expect(shiftIdFor(t, MON3)).toBe("m");
    // anche prima dell'inizio
    expect(shiftIdFor(t, "2026-12-07")).toBe("p");
    expect(timesForDay(t, MON2)).toMatchObject({ training: "09:00", "meal:pranzo": "11:45" });
  });

  it("un turno vale solo nei suoi giorni di lavoro (di base lunedì-venerdì)", () => {
    const t = withShifts();
    expect(variantsForDay(t, SAT)).toEqual([]);
    expect(timesForDay(t, SAT).training).toBe("18:30");
  });

  it("il turno di un giorno si cambia a mano, e si torna alla rotazione", () => {
    let t = withShiftPick(withShifts(), MON, "p");
    expect(shiftIdFor(t, MON)).toBe("p");
    expect(rotationShiftFor(t, MON)).toBe("m");
    t = withShiftPick(t, MON, "none");
    expect(shiftIdFor(t, MON)).toBeNull();
    t = withShiftPick(t, MON, null);
    expect(shiftIdFor(t, MON)).toBe("m");
  });

  it("togliere un turno lo toglie anche dalla rotazione", () => {
    const t = withoutVariant(withShifts(), "p");
    expect(variantsOf(t).map(v => v.id)).toEqual(["m"]);
    expect(shiftIdFor(t, MON2)).toBeNull();
  });
});

describe("periodi", () => {
  const holiday = { kind: "period", name: "Ferie", from: "2026-12-24", to: "2027-01-06", days: [], times: { training: "10:00" } };

  it("valgono dalle date scelte e sopra giorni e turni", () => {
    let t = withVariant(base, saturday);
    t = withVariant(t, holiday);
    expect(timesForDay(t, "2026-12-26").training).toBe("10:00"); // sabato in ferie: vince il periodo
    expect(timesForDay(t, "2026-12-26")["meal:pre-workout"]).toBe("08:15"); // il resto del sabato resta
    expect(timesForDay(t, "2027-01-07").training).toBe("18:30");
    expect(timesForDay(t, "2026-12-23").training).toBe("18:30");
  });

  it("anche solo in certi giorni, e senza data di fine", () => {
    const t = withVariant(base, { kind: "period", name: "Estate", from: "2027-06-01", to: "", days: [1, 3], times: { training: "07:00" } });
    expect(usualTimesFor(t, "2027-07-05").training).toBe("07:00"); // lunedì
    expect(usualTimesFor(t, "2027-07-06").training).toBe("18:30"); // martedì
  });

  it("varianti scritte male non rompono la giornata", () => {
    const t = { ...base, varianti: [null, { id: "x", kind: "boh" }, { id: "y", kind: "days", days: ["6"], times: { training: "nope" } }], turni: "rotto" };
    expect(timesForDay(t, SAT).training).toBe("18:30");
    expect(shiftIdFor(t, SAT)).toBeNull();
  });
});

describe("fasce dei pasti dalla scheda", () => {
  it("l'orario indicato nella scheda vale per i pasti di quella fascia, finché l'atleta non sceglie il pasto", () => {
    expect(mealTime({ name: "Pranzo" }, { "slot:pranzo": "13:45" })).toBe("13:45");
    expect(mealTime({ name: "Pranzo" }, { "slot:pranzo": "13:45", "meal:pranzo": "12:30" })).toBe("12:30");
    expect(mealTime({ name: "Spuntino mattina" }, { "slot:spuntino": "10:00" })).toBe("10:00");
  });

  it("pre e post workout seguono l'allenamento (come prima con le 18:30)", () => {
    expect(mealTime({ name: "Pre-workout" }, {})).toBe("17:45");
    expect(mealTime({ name: "Post-workout" }, {})).toBe("20:00");
    expect(mealTime({ name: "Pre-workout" }, { training: "09:00" })).toBe("08:15");
  });
});
