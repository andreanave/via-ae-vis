// Compensare i macro del pasto dopo aver cambiato un alimento (Nave 25/12).
import { afterEach, describe, expect, it } from "vitest";
import { compensate, extrasFor, withinTolerance } from "../src/lib/mealRecalc.js";
import { addedSwaps, buildDay, dropCompensation, mealSummary, settleCompensation, swapsOf } from "../src/lib/dayPlan.js";
import { foodChange, mealFoods, withChanges } from "../src/lib/dayVariations.js";
import { mealVariations } from "../src/lib/mealVariations.js";
import { habitChoices } from "../src/lib/kitchen/planDays.js";
import { makeAvoid } from "../src/lib/kitchen/avoid.js";
import { resolvePractice, setPractice } from "../src/lib/practice.js";

const v = (kcal, carbs_g, protein_g, fat_g) => ({ kcal, carbs_g, protein_g, fat_g });
const pasta = { key: "g1", name: "Pasta di semola", grams: 80, per100: v(353, 72, 12, 1.4), role: "carbs" };
const olio = { key: "g3", name: "Olio extravergine", grams: 10, per100: v(899, 0, 0, 99.9), role: "fat" };
const fatDown = { kcal: -54, carbs_g: 0, protein_g: 0, fat_g: -6 };
const names = ways => ways.map(w => w.changes.map(c => `${c.name} ${c.from}→${c.to}`).join(" + "));

afterEach(() => setPractice(null));

describe("alimento meno grasso", () => {
  it("prima l'olio che c'è già, poi frutta secca o fondente come alternative", () => {
    const ways = compensate(fatDown, [pasta, olio], extrasFor({ mealName: "Pranzo", names: [pasta.name, olio.name] }));
    expect(names(ways)[0]).toBe("Olio extravergine 10→15");
    expect(ways.length).toBe(3);
    expect(names(ways).join()).toMatch(/Mandorle|Noci/);
    for (const w of ways) expect(withinTolerance(w.after), names([w])[0]).toBe(true);
  });
  it("senza grassi nel pasto si aggiunge un alimento: olio a pranzo, mai a colazione", () => {
    const at = mealName => names(compensate(fatDown, [pasta], extrasFor({ mealName, names: [] }))).join();
    expect(at("Pranzo")).toMatch(/Olio extravergine d'oliva 0→[567]/);
    expect(at("Colazione")).not.toMatch(/Olio|Avocado/);
    expect(at("Colazione")).toMatch(/Mandorle|Noci/);
  });
  it("mai un alimento a cui l'atleta è allergico o che il coach esclude", () => {
    const avoid = makeAvoid({ allergens: ["frutta_a_guscio"] });
    expect(extrasFor({ mealName: "Colazione", avoid }).map(e => e.name).join()).not.toMatch(/Mandorle|Noci/);
    setPractice(resolvePractice({ nutrition: { excluded: ["cioccolato"] } }));
    expect(extrasFor({ mealName: "Colazione" }).map(e => e.id)).not.toContain("fondente");
  });
});

describe("qualche carboidrato in meno", () => {
  it("15 g in meno: 20 g di pasta in più", () => {
    const ways = compensate({ kcal: -62, carbs_g: -15, protein_g: 0, fat_g: 0 }, [pasta, olio]);
    expect(names(ways)[0]).toBe("Pasta di semola 80→100");
  });
  it("niente esagerazioni: un buco grande non si copre con mezzo piatto in più", () => {
    const extras = extrasFor({ mealName: "Pranzo" });
    for (const d of [{ kcal: -480, carbs_g: -120, protein_g: 0, fat_g: 0 }, { kcal: -270, carbs_g: 0, protein_g: 0, fat_g: -30 }]) {
      for (const w of compensate(d, [pasta, olio], extras)) expect(w.level).not.toBe("ok");
    }
  });
  it("un cambio piccolo non chiede niente; un di più si toglie, senza aggiungere", () => {
    const extras = extrasFor({ mealName: "Pranzo" });
    expect(compensate(v(-5, -1, 0.5, -0.5), [pasta, olio], extras)).toEqual([]);
    const ways = compensate({ kcal: 54, carbs_g: 0, protein_g: 0, fat_g: 6 }, [pasta, olio], extras);
    expect(names(ways)).toEqual(["Olio extravergine 10→4"]);
  });
});

describe("la compensazione nel diario", () => {
  const c = (name, qty) => ({ name, qty, unit: "g" });
  const meal = { key: "p", name: "Pranzo", printed: { kcal: 700, carbs: 80, protein: 45, fat: 20 }, groups: [
    { key: "g1", options: [{ key: "o1", components: [c("Riso", 80)] }, { key: "o2", components: [c("Pasta di semola", 80)] }] },
    { key: "g2", options: [{ key: "o1", components: [c("Manzo", 150)] }] },
  ] };
  const beef = { foodId: "f", name: "Tacchino", grams: 150, by: "protein_g", per100: v(110, 0, 24, 1), replaces: { name: "Manzo", grams: 150, per100: v(150, 0, 22, 6) }, optionKey: "o1" };
  const more = { name: "Pasta di semola", grams: 90, by: "ricalibra", per100: pasta.per100, replaces: { name: "Pasta di semola", grams: 80, per100: pasta.per100 }, optionKey: "o2", first: false };
  const nuts = { foodId: null, name: "Mandorle", grams: 10, by: "aggiunta", per100: v(603, 4.6, 22, 55.3), replaces: { name: "", grams: 0, per100: v(603, 4.6, 22, 55.3) } };
  const choices = { g1: { custom: more }, g2: { custom: beef }, "+mandorle": { custom: nuts } };
  const log = { kind: "meal", day: "2026-12-25", item_key: "p", item_name: "Pranzo", status: "done", choices, note: "" };

  it("si conta nei valori e si legge nel riassunto e dal coach", () => {
    expect(swapsOf(meal, choices)).toHaveLength(3);
    expect(mealSummary(meal, choices)).toBe("Pasta di semola 90 g, Tacchino 150 g, Mandorle 10 g");
    const day = buildDay({ content: { weekPattern: Array(7).fill("A"), dayTypes: [{ key: "A", meals: [meal] }] }, date: new Date("2026-12-25T15:00:00"), logs: [log] });
    expect(day.items.find(i => i.kind === "meal").macros).toMatchObject({ fat: 18, carbs: 88 });
    expect(mealVariations(log).map(x => x.text)).toContain("Aggiunto per compensare: Mandorle 10 g");
  });
  it("cambiando o togliendo la sostituzione se ne va, e resta l'alternativa scelta", () => {
    expect(dropCompensation(choices)).toEqual({ g1: "o2", g2: { custom: beef } });
    expect(settleCompensation(choices, { ...choices, g2: { custom: { ...beef, grams: 120 } } })["+mandorle"]).toBeUndefined();
    expect(addedSwaps(settleCompensation(choices, { ...choices, g3: { text: "zucchine" } }))).toHaveLength(1);
    const row = mealFoods(meal, choices).find(f => f.key === "g2");
    expect(withChanges(choices, [[row, null]])).toEqual({ g1: "o2" });
    const rice = mealFoods(meal, choices).find(f => f.key === "g1");
    expect(foodChange(rice, { grams: 40 }).by).toBe("quantita");
  });
  it("spesa e meal prep restano sull'alternativa scelta, non sul ritocco di un giorno", () => {
    const h = habitChoices([log]);
    expect(h.get("g1")).toBe("o2");
    expect(h.has("+mandorle")).toBe(false);
  });
});
