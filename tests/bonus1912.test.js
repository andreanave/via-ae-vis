import { describe, expect, it } from "vitest";
import { exerciseHistory, exerciseList } from "../src/lib/exerciseHistory.js";
import { setTrends } from "../src/lib/workoutTrend.js";
import { dailyValue } from "../src/lib/checkinMath.js";

const workouts = [
  { id: "a", status: "done", performed_on: "2026-12-10", finished_at: "2026-12-10T10:00:00Z" },
  { id: "b", status: "done", performed_on: "2026-12-12", finished_at: "2026-12-12T10:00:00Z", bonus: true },
];
const sets = [
  { id: "s1", workout_id: "a", exercise_name: "Panca piana", set_index: 0, load: 80, reps: 8, done_at: "x" },
  { id: "s2", workout_id: "b", exercise_name: "Panca piana", set_index: 0, load: 100, reps: 3, done_at: "x" },
];

describe("Allenamento bonus (Nave 19/12)", () => {
  it("non entra nello storico degli esercizi della scheda", () => {
    expect(exerciseList(workouts, sets)).toHaveLength(1);
    const h = exerciseHistory(workouts, sets, "Panca piana");
    const loads = JSON.stringify(h);
    expect(loads).toContain("80");
    expect(loads).not.toContain("100");
  });
  it("non entra nei confronti verde/rosso", () => {
    const t = setTrends(workouts, sets);
    expect(t.has("s2")).toBe(false);
  });
});

describe("Note del giorno (Nave 19/12)", () => {
  it("le note del mattino e della sera si sommano", () => {
    const v = dailyValue({
      morning: { values: { day_notes: { v: "Dormito male" } } },
      evening: { values: { day_notes: { v: "Gonfiore dopo cena" } } },
    }, "day_notes")?.v;
    expect(String(v)).toContain("Dormito male");
    expect(String(v)).toContain("Gonfiore dopo cena");
  });
});

import { allergensInName } from "../src/lib/planSuggestions.js";
describe("Allergie frutta e verdura fresca (Nave 19/12)", () => {
  it("riconosce frutta e verdura fresche, non la frutta secca", () => {
    expect(allergensInName("Mela golden")).toContain("frutta_fresca");
    expect(allergensInName("Zucchine grigliate")).toContain("verdura_fresca");
    expect(allergensInName("Frutta secca mista")).not.toContain("frutta_fresca");
    expect(allergensInName("Pasta al pomodoro")).toEqual(expect.arrayContaining(["glutine", "verdura_fresca"]));
  });
});

import { addGroup, addMeal, addRecipeAlternative, removeGroup, removeMeal, removeOption, setQty, setSupplements } from "../src/lib/planEdit.js";
import { supplementsFor } from "../src/lib/fiber/planDay.js";
describe("Modifiche rapide della dieta (Nave 19/12)", () => {
  const opt = (key, name, qty) => ({ key, isDefault: false, components: [{ name, qty, unit: "g", raw: `${name} ${qty}g` }], notes: [] });
  const content = { dayTypes: [{ key: "A", meals: [{ key: "A.1", name: "Pranzo", groups: [{ key: "A.1.g1", options: [opt("A.1.g1.c1", "Riso", 80), opt("A.1.g1.c2", "Pasta", 80)] }] }] }],
    supplements: [{ name: "Creatina", dose: { qty: 3, unit: "g" }, schedule: "daily", raw: "Creatina: 3 g" }] };
  const g = c => c.dayTypes[0].meals[0].groups;
  it("cambia i grammi e toglie un'alternativa (anche del PDF), lasciandone almeno una", () => {
    const a = setQty(content, "A.1.g1", "A.1.g1.c1", 0, 70);
    expect(g(a)[0].options[0].components[0].qty).toBe(70);
    const b = removeOption(a, "A.1.g1", "A.1.g1.c2");
    expect(g(b)[0].options).toHaveLength(1);
    expect(g(removeOption(b, "A.1.g1", "A.1.g1.c1"))[0].options).toHaveLength(1);
  });
  it("aggiunge e toglie alimenti, spuntini e ricette", () => {
    const a = addGroup(content, "A", "A.1", { name: "Olio", grams: 10 });
    expect(g(a)).toHaveLength(2);
    expect(g(removeGroup(a, g(a)[1].key))).toHaveLength(1);
    const b = addMeal(content, "A", "Spuntino");
    expect(b.dayTypes[0].meals.map(m => m.name)).toEqual(["Pranzo", "Spuntino"]);
    expect(removeMeal(b, "A", b.dayTypes[0].meals[1].key).dayTypes[0].meals).toHaveLength(1);
    const r = addRecipeAlternative(content, "A.1.g1", { id: "r1", title: "Pinsa fit" });
    expect(g(r)[0].options.at(-1)).toMatchObject({ recipeId: "r1", addedBy: "coach" });
  });
  it("integratori nei giorni scelti", () => {
    const c = setSupplements(content, [{ name: "Omega 3", dose: { qty: 2, unit: "capsula" }, schedule: "weekdays", weekdays: [1, 3], editedByCoach: true }]);
    expect(c.supplements[0].raw).toBe("Omega 3: 2 capsula");
    const monday = new Date("2026-12-14T09:00:00");
    const tuesday = new Date("2026-12-15T09:00:00");
    expect(supplementsFor(c, monday)[0].today).toBe(true);
    expect(supplementsFor(c, tuesday)[0].today).toBe(false);
  });
});
