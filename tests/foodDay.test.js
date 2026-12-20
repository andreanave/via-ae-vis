import { describe, expect, it } from "vitest";
import { foodDayState } from "../src/lib/foodDay.js";

const opt = (key, name) => ({ key, components: [{ name, qty: 100, unit: "g" }] });
const meal = (key, name) => ({ key, name, groups: [{ key: "g1", options: [opt("o1", "Yogurt greco"), opt("o2", "Skyr")] }] });
const content = { startDate: "2026-10-19", weekPattern: ["A", "A", "A", "A", "A", "A", "A"],
  dayTypes: [{ key: "A", label: "A", meals: [meal("c", "Colazione"), meal("p", "Pranzo"), meal("s", "Cena")] }] };
const DAY = "2026-12-10";
const at = hm => new Date(`${DAY}T${hm}:00`);
const log = (key, extra = {}) => ({ day: DAY, kind: "meal", item_key: key, item_name: key, status: "done", choices: {}, ...extra });

describe("pasti nella dashboard (Nave 10/12)", () => {
  it("oggi un pasto con un'alternativa del piano conta come fatto", () => {
    const r = foodDayState({ day: DAY, today: DAY, content, logs: [log("c", { choices: { g1: "o2" } })], now: at("06:00") });
    expect(r).toMatchObject({ food: "half", done: 1, planned: 3 });
  });

  it("oggi, passati tutti gli orari, i pasti sono fatti anche con alternative", () => {
    const logs = [log("c", { choices: { g1: "o2" } }), log("p", { choices: { g1: { custom: { name: "Skyr", grams: 170 } } } })];
    expect(foodDayState({ day: DAY, today: DAY, content, logs, now: at("23:30") })).toMatchObject({ food: "full", done: 3 });
  });

  it("oggi un pasto saltato si vede, prima di tutto è da fare", () => {
    expect(foodDayState({ day: DAY, today: DAY, content, logs: [], now: at("06:00") }).food).toBe("todo");
    expect(foodDayState({ day: DAY, today: DAY, content, logs: [log("c", { status: "skipped" })], now: at("09:00") })).toMatchObject({ food: "half", skipped: 1 });
  });

  it("i giorni passati sono come da piano salvo i saltati", () => {
    expect(foodDayState({ day: "2026-12-09", today: DAY, content, logs: [] }).food).toBe("full");
  });

  it("spunta tolta («non ancora fatto»): non conta nemmeno passato l'orario, poi si rispunta (Nave 20/12)", () => {
    const open = [log("c", { status: "open" })];
    expect(foodDayState({ day: DAY, today: DAY, content, logs: open, now: at("23:30") })).toMatchObject({ food: "half", done: 2 });
    expect(foodDayState({ day: DAY, today: DAY, content, logs: [log("c")], now: at("23:30") })).toMatchObject({ food: "full", done: 3 });
    expect(foodDayState({ day: "2026-12-09", today: DAY, content, logs: [{ ...open[0], day: "2026-12-09" }] })).toMatchObject({ food: "half", done: 2 });
  });
});

import { mealVariations, offPlanDay } from "../src/lib/mealVariations.js";
describe("pasto con la spunta tolta per il coach (Nave 20/12)", () => {
  it("le scelte di un pasto non ancora fatto non contano come variazioni né come scostamento", () => {
    const choices = { "@composto": { items: [{ name: "Pizza", grams: 300, kcal: 800, carbs_g: 100, protein_g: 30, fat_g: 30 }], offPlan: { from: "replace", planned: { kcal: 500 } } } };
    const open = { kind: "meal", item_key: "c", status: "open", choices };
    expect(mealVariations(open)).toEqual([]);
    expect(offPlanDay([open]).offPlan).toBe(0);
    expect(mealVariations({ ...open, status: "done" }).length).toBeGreaterThan(0);
  });
});
