import { describe, expect, it } from "vitest";
import { inLabel, nearestMeal, readMealNowFirst, writeMealNowFirst } from "../src/lib/nearestMeal.js";
import { navKind, readActiveWorkout, tabOf, writeActiveWorkout } from "../src/app/sections.js";

const meal = (key, time, extra = {}) => ({ kind: "meal", time, meal: { key }, done: false, skipped: false, logged: false, ...extra });
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const at = hm => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };

describe("pasto dell'ora", () => {
  const items = [meal("c", "07:30"), meal("p", "13:00"), meal("s", "20:30"), { kind: "supplement", time: "13:30" }];
  it("appena iniziato e non segnato: Adesso", () => {
    expect(nearestMeal(items, at("13:40"))).toMatchObject({ when: "now", item: { meal: { key: "p" } } });
  });
  it("oltre l'ora dal suo orario: il prossimo, con quanto manca", () => {
    expect(nearestMeal(items, at("14:10"))).toMatchObject({ when: "next", in: 380, item: { meal: { key: "s" } } });
  });
  it("già segnato fatto o saltato: si passa al prossimo", () => {
    const list = [meal("p", "13:00", { logged: true, done: true }), meal("s", "20:30")];
    expect(nearestMeal(list, at("13:10")).item.meal.key).toBe("s");
    expect(nearestMeal([meal("p", "13:00", { skipped: true, logged: true })], at("13:10"))).toBeNull();
  });
  it("dato per fatto dall'orario ma non segnato resta Adesso", () => {
    expect(nearestMeal([meal("p", "13:00", { done: true })], at("13:30")).when).toBe("now");
  });
  it("dopo l'ultimo pasto non c'è niente", () => { expect(nearestMeal(items, at("22:00"))).toBeNull(); });
  it("etichetta del tempo e interruttore ricordato", () => {
    expect(inLabel(25)).toBe("tra 25 min");
    expect(inLabel(80)).toBe("tra 1 h 20 min");
    expect(inLabel(120)).toBe("tra 2 h");
    const s = mem();
    expect(readMealNowFirst(s)).toBe(true);
    writeMealNowFirst(false, s);
    expect(readMealNowFirst(s)).toBe(false);
  });
});

describe("navigazione", () => {
  it("ogni schermata appartiene alla sua scheda", () => {
    expect(tabOf("/cucina/ricette")).toBe("/alimentazione");
    expect(tabOf("/notifiche")).toBe("/messaggi");
    expect(tabOf("/andamento")).toBe("/dashboard");
    expect(tabOf("/orari")).toBe("/");
    expect(tabOf("/allenamento/registro/w1")).toBe("/allenamento");
  });
  it("tipo di passaggio: scheda, avanti, indietro", () => {
    expect(navKind("/alimentazione", "/dashboard", false)).toBe("tab");
    expect(navKind("/allenamento", "/allenamento/storico", false)).toBe("push");
    expect(navKind("/allenamento/storico", "/allenamento", true)).toBe("back");
    expect(navKind("/x", "/x", false)).toBeNull();
  });
  it("seduta in corso ricordata solo se è una seduta", () => {
    const s = mem();
    writeActiveWorkout("a1", "/allenamento/seduta/w2", s);
    expect(readActiveWorkout("a1", s)).toBe("/allenamento/seduta/w2");
    writeActiveWorkout("a1", null, s);
    expect(readActiveWorkout("a1", s)).toBeNull();
    s.setItem("app.active-workout.a1", "/altro");
    expect(readActiveWorkout("a1", s)).toBeNull();
  });
});

import { searchMeals, searchPlan, searchSupplements } from "../src/lib/planSearch.js";

describe("ricerca nel piano (in cima a Nutrizione)", () => {
  const o = (name, qty) => ({ components: [{ name, qty, unit: "g" }] });
  const content = { dayTypes: [
    { key: "A", meals: [{ key: "p", name: "Pranzo", groups: [{ options: [o("Riso basmati", 80), o("Pasta di semola", 80)] }] },
      { key: "c", name: "Cena", groups: [{ options: [o("Petto di pollo", 150)] }] }] },
    { key: "B", meals: [{ key: "p", name: "Pranzo", groups: [{ options: [o("Riso basmati", 80)] }] }] },
  ] };
  it("trova pasto e quantità, con i giorni e senza accenti né maiuscole", () => {
    expect(searchPlan(content, "RISO")).toEqual([{ mealKey: "p", mealName: "Pranzo", name: "Riso basmati", qty: "80 g", alt: false, days: ["A", "B"] }]);
    expect(searchPlan(content, "pasta")[0]).toMatchObject({ alt: true, days: ["A"] });
    expect(searchPlan(content, "pollo petto")[0].mealName).toBe("Cena");
    expect(searchPlan(content, "r")).toEqual([]);
  });
  it("trova i pasti per nome, con i giorni in cui ci sono", () => {
    expect(searchMeals(content, "pranz")).toEqual([{ mealKey: "p", mealName: "Pranzo", days: ["A", "B"] }]);
    expect(searchMeals(content, "x")).toEqual([]);
  });
  it("trova gli integratori per nome o prodotto, anche l'alternativa", () => {
    const plan = { supplements: [{ name: "Omega 3", product: "Omegor", dose: { qty: 2, unit: "capsula" } },
      { name: "Vitamina D", product: "Dibase", alternatives: [{ product: "Depura" }] }] };
    expect(searchSupplements(plan, "omega")).toEqual([{ name: "Omega 3", detail: "Omegor · 2 capsule" }]);
    expect(searchSupplements(plan, "depura").map(s => s.name)).toEqual(["Vitamina D"]);
    expect(searchSupplements(plan, "riso")).toEqual([]);
  });
});
