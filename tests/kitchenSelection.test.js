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
