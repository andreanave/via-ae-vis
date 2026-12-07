// Sposta l'allenamento di un giorno e integratori segnati a mano o in automatico (Nave 7/12).
import { describe, expect, it } from "vitest";
import { SUPP_MODE_KEY, buildDay, dayOnlyTimes, isWorkoutMeal, timesForDay, withDayTimes } from "../src/lib/dayPlan.js";
import { supplementSchedule } from "../src/lib/push.js";

const content = {
  weekPattern: ["A", "A", "A", "A", "A", "A", "A"],
  dayTypes: [{ key: "A", label: "Allenamento", meals: [
    { key: "c", name: "Colazione", groups: [] }, { key: "sm", name: "Spuntino mattina", groups: [] },
    { key: "p", name: "Pranzo", groups: [] }, { key: "pw", name: "Pre-Workout", groups: [] },
    { key: "i", name: "Intra-workout", groups: [] }, { key: "s", name: "Cena", groups: [] },
  ] }],
  supplements: [
    { name: "Creatina", dose: { qty: 1, unit: "capsula" }, moment: "a colazione" },
    { name: "EAA", dose: { qty: 1, unit: "misurino" }, moment: "durante l'allenamento" },
  ],
};
const date = new Date("2026-12-07T08:00:00");
const iso = "2026-12-07";
const training = { kind: "training", label: "A" };
const base = { training: "18:30", "meal:pre-workout": "17:45", "meal:spuntino mattina": "10:30" };

describe("orari solo per un giorno", () => {
  const moved = withDayTimes(base, iso, { training: "09:00", "meal:pre-workout": "08:15", "meal:spuntino mattina": "17:45" });

  it("valgono solo quel giorno, sopra le fasce di sempre", () => {
    expect(timesForDay(moved, iso)).toMatchObject({ training: "09:00", "meal:pre-workout": "08:15" });
    expect(timesForDay(moved, "2026-12-08").training).toBe("18:30");
    expect(moved.training).toBe("18:30");
  });

  it("l'allenamento si sposta con l'intra-workout e gli integratori della seduta; gli altri pasti restano dove sono", () => {
    const onlyTraining = withDayTimes(base, iso, { training: "09:00" });
    const items = buildDay({ content, date, times: onlyTraining, training }).items;
    const at = id => items.find(i => i.id === id)?.time;
    expect(at("training")).toBe("09:00");
    expect(at("meal:i")).toBe("09:00");
    expect(at("supplement:EAA")).toBe("09:00");
    expect(at("meal:pw")).toBe("17:45");
    expect(at("meal:sm")).toBe("10:30");
    // Il giorno dopo tutto torna come sempre.
    const tomorrow = buildDay({ content, date: new Date("2026-12-08T08:00:00"), times: onlyTraining, training }).items;
    expect(tomorrow.find(i => i.id === "training").time).toBe("18:30");
  });

  it("i pasti scambiati a mano valgono per oggi", () => {
    const items = buildDay({ content, date, times: moved, training }).items;
    expect(items.find(i => i.id === "meal:pw").time).toBe("08:15");
    expect(items.find(i => i.id === "meal:sm").time).toBe("17:45");
  });

  it("salva solo quello che cambia e toglie i giorni passati", () => {
    const old = { ...base, "day:2026-12-01": { training: "07:00" } };
    const out = withDayTimes(old, iso, { training: "18:30", "meal:cena": "21:00", bad: "boh" });
    expect(out["day:2026-12-01"]).toBeUndefined();
    expect(dayOnlyTimes(out, iso)).toEqual({ "meal:cena": "21:00" });
    expect(withDayTimes(out, iso, {})[`day:${iso}`]).toBeUndefined();
  });

  it("riconosce i pasti attaccati alla seduta", () => {
    expect(["Pre-Workout", "Post allenamento", "Spuntino mattina"].map(isWorkoutMeal)).toEqual([true, true, false]);
  });

  it("gli avvisi degli integratori seguono gli orari del giorno", () => {
    const times = withDayTimes({ "supp:Creatina": "08:00" }, iso, { "supp:Creatina": "06:30" });
    const sched = supplementSchedule({ content, times }, new Date("2026-12-07T05:00:00Z"), 2);
    expect(sched.map(s => [s.day, s.key])).toEqual([[iso, "Creatina"], ["2026-12-08", "Creatina"]]);
    expect(new Date(sched[0].due).toISOString()).toBe("2026-12-07T05:30:00.000Z");
    expect(new Date(sched[1].due).toISOString()).toBe("2026-12-08T07:00:00.000Z");
  });
});

describe("integratori a mano o in automatico", () => {
  const supp = (times, opts = {}) => buildDay({ content, date, now: opts.now || new Date("2026-12-07T12:00:00"), times, training: opts.training || training, logs: opts.logs || [] })
    .items.filter(i => i.kind === "supplement");

  it("di base si spuntano a mano: passato l'orario non risultano presi", () => {
    expect(supp({}).find(i => i.name === "Creatina").done).toBe(false);
  });

  it("in automatico contano presi passato l'orario, e la spunta tolta resta tolta", () => {
    const times = { [SUPP_MODE_KEY]: "auto" };
    expect(supp(times).find(i => i.name === "Creatina")).toMatchObject({ done: true, auto: true });
    expect(supp(times, { now: new Date("2026-12-07T06:00:00") }).find(i => i.name === "Creatina").done).toBe(false);
    const skipped = supp(times, { logs: [{ kind: "supplement", item_key: "Creatina", status: "skipped" }] });
    expect(skipped.find(i => i.name === "Creatina").done).toBe(false);
  });

  it("in automatico quelli della seduta contano presi quando la seduta parte, non prima", () => {
    const times = { [SUPP_MODE_KEY]: "auto", training: "09:00" };
    expect(supp(times).find(i => i.name === "EAA").done).toBe(false);
    expect(supp(times, { training: { kind: "resume", label: "A" } }).find(i => i.name === "EAA").done).toBe(true);
  });

  it("gli avvisi partono anche in automatico", () => {
    const sched = supplementSchedule({ content, times: { [SUPP_MODE_KEY]: "auto" } }, new Date("2026-12-07T05:00:00Z"), 1);
    expect(sched.map(s => s.key)).toEqual(["Creatina"]);
  });
});
