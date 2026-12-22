// Difetti trovati provando il to-do (21/12): pasti in coda visibili, «mela» prima delle melanzane, pizza e cola senza IA.
import { describe, expect, it } from "vitest";
import { searchExact, searchSmart } from "../src/lib/catalogSearch.js";
import { shortValue } from "../src/lib/dayReport.js";
import { resolveItems } from "../src/lib/offPlan.js";
import { enqueue, queuedMeals } from "../src/lib/outbox.js";
import { withQueuedMeals } from "../src/features/nutrition/mealLogApi.js";

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const food = (id, name) => ({ id, name, search_text: name.toLowerCase(), source: "crea", status: "verified", kcal: 50, carbs_g: 1, protein_g: 1, fat_g: 1 });

describe("pasti che aspettano la rete", () => {
  const args = { athleteId: "a1", day: "2026-12-21", kind: "meal", key: "p", name: "Pranzo", planId: null, status: "open", choices: {}, choiceNames: [], note: "", updatedAt: "2026-12-21T12:00:00Z" };
  it("la modifica in coda copre la riga del database e quella nuova si aggiunge", () => {
    const st = memory();
    enqueue({ key: "1", kind: "meal", args }, st);
    enqueue({ key: "2", kind: "meal", args: { ...args, key: "c", status: "done" } }, st);
    enqueue({ key: "3", kind: "mealDelete", args: { athleteId: "a1", day: "2026-12-21", kind: "meal", key: "s" } }, st);
    enqueue({ key: "4", kind: "meal", args: { ...args, day: "2026-12-20" } }, st);
    const row = (id, item_key) => ({ id, day: "2026-12-21", kind: "meal", item_key, status: "done", created_at: "x" });
    const out = withQueuedMeals([row("m1", "p"), row("m2", "s")], queuedMeals("a1", "2026-12-21", "2026-12-21", st));
    expect(out.map(r => [r.id, r.item_key, r.status])).toEqual([["m1", "p", "open"], [null, "c", "done"]]);
    expect(queuedMeals("a2", "2026-12-21", "2026-12-21", st)).toEqual([]);
  });
});

describe("ricerca", () => {
  const foods = [food("1", "Melanzane, crude"), food("2", "Melagrane, fresche"), food("3", "Mela Golden, polpa e buccia, cruda")];
  it("la parola intera viene prima", () => {
    expect(searchExact(foods, "mela")[0].id).toBe("3");
    expect(searchSmart(foods, "mela")[0].id).toBe("3");
  });
  it("pizza margherita e coca cola trovano la voce del catalogo", async () => {
    const list = [food("p", "Pizza con pomodoro e mozzarella"), food("c", "Bevanda tipo cola")];
    const out = await resolveItems([{ name: "Pizza margherita", grams: 320 }, { name: "Coca cola", grams: 330 }], async q => searchExact(list, q));
    expect(out.map(i => i.foodId)).toEqual(["p", "c"]);
  });
});

it("le medie si scrivono con la virgola", () => {
  expect(shortValue({ type: "scale", max: 10 }, { v: 6.6 })).toBe("6,6 / 10");
});
