// Meal prep e spesa a scelta: pasti, porzioni e alimenti decisi dall'atleta, prima riga della dieta come proposta.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseFiberPlan } from "../src/lib/fiber/parseFiber.js";
import { defaultSelection, mealSlots, prepFromPortions, selectedPortions, shoppingFromPortions, slotChoice } from "../src/lib/kitchen/selection.js";

const content = parseFiberPlan(readFileSync("tests/fixtures/fiber-finto.txt", "utf8"), { fileName: "3-Prova-Alimentazione-da-2-Marzo-27.pdf" });
const MON = "2027-03-01"; // lun A, mar B, mer A

describe("pasti a scelta", () => {
  const slots = mealSlots(content, MON, 3);
  const pranzoA = slots.find(s => s.name === "Pranzo" && s.dayKey === "A");

  it("raggruppa i pasti per tipo di giorno con i giorni in cui capitano", () => {
    expect(pranzoA.days).toEqual(["2027-03-01", "2027-03-03"]);
    expect(pranzoA.label).toBe("Pranzo · giorno A");
    expect(slots.find(s => s.name === "Pranzo" && s.dayKey === "B").days).toEqual(["2027-03-02"]);
  });

  it("senza scelte propone la prima riga della dieta, solo per i pasti indicati", () => {
    const sel = defaultSelection(slots, ["Pranzo"]);
    expect(sel[pranzoA.key].count).toBe(2);
    expect(Object.values(sel).filter(c => c.count > 0)).toHaveLength(2);
    const portions = selectedPortions(slots, sel);
    expect(portions).toHaveLength(3);
    expect(portions[0].components[0].name).toBe("Pasta integrale");
  });

  it("l'atleta sceglie l'alternativa, la quantità e quante porzioni", () => {
    const group = pranzoA.meal.groups[0];
    const sel = defaultSelection(slots, ["Pranzo"]);
    sel[pranzoA.key] = { count: 1, picks: { [group.key]: group.options[1].key }, grams: { [group.key]: 120 } };
    const choice = slotChoice(group, sel[pranzoA.key]);
    expect(choice.components[0]).toMatchObject({ name: "Farro", qty: 120 });
    expect(choice.suggested).toBe(false);
    const portions = selectedPortions(slots, sel).filter(p => p.slot === pranzoA.key);
    expect(portions).toHaveLength(1);
    const { items } = prepFromPortions(portions);
    expect(items.find(i => i.name === "Farro").rawTotal).toBe(120);
    expect(items.find(i => i.name === "Farro").cookedTotal).toBeNull();
  });

  it("la spesa somma le stesse porzioni e può aggiungere gli integratori", () => {
    const sel = defaultSelection(slots, ["Pranzo"]);
    const list = shoppingFromPortions(selectedPortions(slots, sel), [{ name: "Creatina", dose: { qty: 5, unit: "g" } }]);
    expect(list.find(i => i.name === "Pasta integrale").text).toBe("200 g");
    expect(list.find(i => i.name === "Creatina").aisle).toBe("integratori");
  });
});

// Revisione 5/12 sera: le esclusioni valgono anche per spesa e meal prep (prima ripartiva dalla prima riga).
describe("esclusioni in spesa e meal prep", async () => {
  const { makeAvoid } = await import("../src/lib/kitchen/avoid.js");
  const slots = mealSlots(content, MON, 3);
  const pranzoA = slots.find(s => s.name === "Pranzo" && s.dayKey === "A");
  const pasta = pranzoA.meal.groups[0];

  const avoid = name => /pasta/i.test(name);
  it("riconosce gli alimenti da evitare dalle esclusioni dell'atleta", () => {
    expect(makeAvoid({ allergens: ["glutine"] })("Pasta integrale")).toBe(true);
    expect(makeAvoid({ lactose_intolerant: true, allergens: [] })("Yogurt bianco magro")).toBe(true);
    expect(makeAvoid({ allergens: ["pesce"] })("Petto di pollo")).toBe(false);
  });

  it("senza scelta usa la prima opzione compatibile, mai quella esclusa", () => {
    const choice = slotChoice(pasta, {}, avoid);
    expect(choice.option.components[0].name).not.toMatch(/pasta/i);
    expect(choice.blocked).toBe(false);
    const names = selectedPortions(slots, defaultSelection(slots, ["Pranzo"]), avoid).flatMap(p => p.components.map(c => c.name));
    expect(names.some(n => /pasta/i.test(n))).toBe(false);
  });

  it("una scelta salvata esclusa non entra, a meno che l'atleta la confermi", () => {
    const picks = { [pasta.key]: pasta.options[0].key };
    expect(slotChoice(pasta, { picks }, avoid).option.key).not.toBe(pasta.options[0].key);
    const forced = slotChoice(pasta, { picks, allow: { [pasta.key]: true } }, avoid);
    expect(forced.option.key).toBe(pasta.options[0].key);
    expect(forced.avoided).toBe(true);
  });

  it("se nessuna opzione è compatibile la riga resta fuori e il pasto è incompleto", () => {
    const avoid = makeAvoid({ allergens: ["glutine"] }); // pasta e farro
    const choice = slotChoice(pasta, {}, avoid);
    expect(choice.blocked).toBe(true);
    expect(choice.components).toEqual([]);
    const portions = selectedPortions(slots, defaultSelection(slots, ["Pranzo"]), avoid).filter(p => p.slot === pranzoA.key);
    expect(portions.every(p => p.incomplete)).toBe(true);
    const list = shoppingFromPortions(portions);
    expect(list.some(i => /pasta|farro/i.test(i.name))).toBe(false);
  });

  it("senza esclusioni non cambia nulla", () => {
    expect(makeAvoid(null)).toBeNull();
    expect(makeAvoid({ lactose_intolerant: false, allergens: [] })).toBeNull();
    expect(slotChoice(pasta, {}, null).option.key).toBe(pasta.options[0].key);
  });
});

describe("spesa a confezioni (prove iPhone 5/12 sera)", () => {
  it("yogurt sempre da 150 g: 4 vasetti, non 600 g sfusi", async () => {
    const { buyText } = await import("../src/lib/kitchen/shopping.js");
    expect(buyText({ name: "Yogurt greco 0%", qty: 600, unit: "g", uses: 4, each: new Set([150]) })).toBe("4 × 150 g (600 g)");
    expect(buyText({ name: "Pasta integrale", qty: 200, unit: "g", uses: 2, each: new Set([100]) })).toBe("200 g");
    expect(buyText({ name: "Yogurt greco 0%", qty: 500, unit: "g", uses: 4, each: new Set([125]) })).toBe("4 × 125 g (500 g)"); // vasetto esatto
    expect(buyText({ name: "Yogurt greco 0%", qty: 275, unit: "g", uses: 2, each: new Set([125, 150]) })).toBe("280 g"); // porzioni diverse: niente vasetto
  });
});
