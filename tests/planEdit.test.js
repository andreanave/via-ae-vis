// Alternative aggiunte dal coach al piano: chiavi stabili, niente doppioni, si tolgono solo le proprie.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseFiberPlan } from "../src/lib/fiber/parseFiber.js";
import { addAlternative, countCoachAlternatives, removeAlternative } from "../src/lib/planEdit.js";

const content = parseFiberPlan(readFileSync("tests/fixtures/fiber-finto.txt", "utf8"), { fileName: "piano-finto.pdf" });
const group = content.dayTypes[0].meals.find(m => m.name === "Pranzo").groups[0];
const groupOf = c => c.dayTypes[0].meals.find(m => m.name === "Pranzo").groups[0];

describe("modifiche del coach al piano", () => {
  it("aggiunge un'alternativa in grammi senza toccare il piano originale", () => {
    const next = addAlternative(content, group.key, { name: "Pane integrale", grams: 120, foodId: "f1" });
    const g = groupOf(next);
    expect(g.options).toHaveLength(group.options.length + 1);
    const added = g.options.at(-1);
    expect(added.key).toBe(`${group.key}.c${group.options.length + 1}`);
    expect(added.components[0]).toMatchObject({ name: "Pane integrale", qty: 120, unit: "g" });
    expect(added.addedBy).toBe("coach");
    expect(groupOf(content).options).toHaveLength(group.options.length);
    expect(g.options.slice(0, -1).map(o => o.key)).toEqual(group.options.map(o => o.key));
    expect(countCoachAlternatives(next)).toBe(1);
  });
  it("non aggiunge due volte lo stesso alimento", () => {
    const once = addAlternative(content, group.key, { name: "Pane integrale", grams: 120, foodId: "f1" });
    const twice = addAlternative(once, group.key, { name: "Pane integrale", grams: 120, foodId: "f1" });
    expect(groupOf(twice).options).toHaveLength(group.options.length + 1);
  });
  it("toglie solo le alternative aggiunte dal coach", () => {
    const next = addAlternative(content, group.key, { name: "Pane integrale", grams: 120, foodId: "f1" });
    const added = groupOf(next).options.at(-1);
    expect(groupOf(removeAlternative(next, group.key, added.key)).options).toHaveLength(group.options.length);
    expect(groupOf(removeAlternative(next, group.key, group.options[1].key)).options).toHaveLength(group.options.length + 1);
  });
});
