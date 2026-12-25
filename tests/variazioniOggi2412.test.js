// «Variazioni di oggi» (Nave 24/12): ridurre, togliere o sostituire solo per un giorno, con il riassunto al coach.
import { describe, expect, it } from "vitest";
import { typicalValues } from "../src/lib/foodTypical.js";
import { mealMacros } from "../src/lib/substitution.js";
import { DAY_KEY, SUMMARY_PREFIX, changesDelta, changesLabel, dayChanges, dayNote, daySummary, daySwaps, foodChange, halfOf, kcalText, mealFoods, ownNote, refreshedNote, withChanges } from "../src/lib/dayVariations.js";
import { aheadKey, buildDay, eatenTotals, withAhead } from "../src/lib/dayPlan.js";
import { mealVariations, mealsToReport } from "../src/lib/mealVariations.js";
import { dayDetail, mealNames, shortNote } from "../src/lib/dayDetail.js";
import { habitChoices } from "../src/lib/kitchen/planDays.js";
import { aliasOf } from "../src/lib/foodMatch.js";

const c = (name, qty, unit = "g") => ({ name, qty, unit });
const opt = (key, ...components) => ({ key, components });
const meal = { key: "p", name: "Pranzo", printed: { kcal: 800, carbs: 100, protein: 50, fat: 20 }, groups: [
  { key: "g1", options: [opt("o1", c("Grissini all'acqua", 60)), opt("o2", c("Gallette (generico)", 50))] },
  { key: "g2", options: [opt("o1", c("Petto di pollo", 150), c("Olio extravergine", 10))] },
  { key: "g3", options: [opt("o1", c("Verdura", 200))] },
  { key: "g4", options: [opt("o1", c("Frutta", 1, "porzione"))] },
  { key: "g5", options: [opt("o1", c("Sale", 2)), ] },
  { key: "g6", options: [opt("o1", c("Olio", 1, "cucchiaio"))] }] };
const content = { dayTypes: [{ key: "A", meals: [meal] }], weekPattern: ["A", "A", "A", "A", "A", "A", "A"] };
const oil = { food: { id: "olio" }, per100: { kcal: 900, carbs_g: 0, protein_g: 0, fat_g: 100 } };
const foods = mealFoods(meal, {});
const food = key => foods.find(f => f.key === key);

describe("variazioni di oggi", () => {
  it("una riga per alimento, anche dentro le opzioni composte; il sale non si varia", () => {
    expect(foods.map(f => f.key)).toEqual(["g1", "g2~0", "g2~1", "g3", "g4", "g6"]);
    expect(food("g1").equals.map(x => x.name)).toEqual(["Gallette (generico)"]);
    expect(food("g6")).toMatchObject({ grams: null, qty: "1 cucchiaio" });
  });

  it("olio dimezzato: scendono solo i suoi valori, e il pasto non è «fuori piano»", () => {
    const sw = foodChange(food("g2~1"), { grams: halfOf(10) }, oil);
    expect(sw).toMatchObject({ name: "Olio extravergine", grams: 5, by: "quantita", part: 1, optionKey: "o1" });
    expect(changesDelta([sw])).toMatchObject({ kcal: -45, fat_g: -5, missing: 0 });
    const choices = withChanges({}, [[food("g2~1"), sw]]);
    const log = { kind: "meal", day: "2026-12-24", item_key: "p", item_name: "Pranzo", status: "done", choices, note: "" };
    const item = buildDay({ content, date: new Date("2026-12-24T14:00:00"), logs: [log] }).items.find(i => i.kind === "meal");
    expect(item.macros).toMatchObject({ kcal: 755, fat: 15, carbs: 100 });
    expect(mealVariations(log)).toEqual([{ kind: "quantity", text: "Olio extravergine: 5 g invece di 10 g" }]);
  });

  it("si toglie anche un alimento senza valori: il coach lo legge, le calorie non si inventano", () => {
    const sw = foodChange(food("g1"), { skipped: true }, null);
    expect(changesDelta([sw])).toMatchObject({ kcal: 0, missing: 1 });
    expect(mealVariations({ kind: "meal", status: "done", choices: { g1: { custom: sw } } })[0].text).toBe("Non mangiato: Grissini all'acqua 60 g");
    const spoon = foodChange(food("g6"), { skipped: true }, null);
    expect(mealVariations({ kind: "meal", status: "done", choices: { g6: { custom: spoon } } })[0].text).toBe("Non mangiato: Olio 1 cucchiaio");
  });

  it("tornando al piano resta l'alternativa scelta; stessa quantità = nessuna variazione", () => {
    const [second] = mealFoods(meal, { g1: "o2" });
    expect(second.name).toBe("Gallette (generico)");
    const sw = foodChange(second, { grams: 25 }, null);
    const varied = withChanges({ g1: "o2" }, [[second, sw]]);
    const [again] = mealFoods(meal, varied);
    expect(foodChange(again, { grams: 50 }, null)).toBeNull();
    expect(withChanges(varied, [[again, null]])).toEqual({ g1: "o2" });
    const [first] = mealFoods(meal, { g1: { custom: foodChange(food("g1"), { skipped: true }) } });
    expect(withChanges({ g1: { custom: first.sw } }, [[first, null]])).toEqual({});
  });

  it("i grammi di una sostituzione già fatta restano una sostituzione", () => {
    const custom = { foodId: "x", name: "Pane", grams: 80, by: "carbs_g", per100: { kcal: 270 }, optionKey: "o1", replaces: { name: "Grissini all'acqua", grams: 60, per100: { kcal: 400 } } };
    const [f] = mealFoods(meal, { g1: { custom } });
    expect(foodChange(f, { grams: 40 }, null)).toMatchObject({ name: "Pane", grams: 40, by: "manual" });
  });

  it("riassunto del giorno: una nota sola, separata da quella dell'atleta, e non è un pasto", () => {
    const sw = foodChange(food("g2~1"), { grams: 5 }, oil);
    const log = { kind: "meal", day: "2026-12-24", item_key: "p", item_name: "Pranzo", status: "open", choices: { "g2~1": { custom: sw } }, note: "" };
    const note = dayNote("Stasera cena della vigilia", daySummary(daySwaps(content, [meal], [log])));
    expect(note).toBe(`Stasera cena della vigilia\n${SUMMARY_PREFIX} −45 kcal. Cambiati: Pranzo`);
    expect(ownNote(note)).toBe("Stasera cena della vigilia");
    const row = { kind: "meal", day: "2026-12-24", item_key: DAY_KEY, item_name: "Variazioni della giornata", status: "done", choices: {}, note };
    expect(mealsToReport([row])).toHaveLength(1);
    expect(buildDay({ content, date: new Date("2026-12-24T14:00:00"), logs: [row] }).items.filter(i => i.kind === "meal")).toHaveLength(1);
    expect(dayChanges(content, [meal], [log, row])).toMatchObject({ count: 1, delta: { kcal: -45 }, note: "Stasera cena della vigilia" });
    // Rimesso il pasto come da piano, il riassunto se ne va e resta solo la nota; senza variazioni nuove non si riscrive.
    expect(refreshedNote(content, [meal], [log, row])).toBeNull();
    expect(refreshedNote(content, [meal], [{ ...log, choices: {} }, row])).toBe("Stasera cena della vigilia");
  });

  it("spesa e meal prep non imparano da un giorno variato", () => {
    const sw = foodChange(food("g1"), { grams: 30 }, null);
    expect(habitChoices([{ kind: "meal", status: "done", day: "2026-12-24", choices: { g1: { custom: sw } } }]).size).toBe(0);
  });

  it("grissini e gallette si cercano con il nome del catalogo", () => {
    expect(aliasOf("Grissini all'acqua")).toEqual(["grissini"]);
    expect(aliasOf("Gallette (generico)")?.[0]).toBe("gallette di riso");
  });
});

describe("correzioni della sera del 24/12", () => {
  it("un alimento generico ha un valore tipico, dichiarato come stima", () => {
    for (const n of ["Crema di frutta secca 100%", "Crema di mandorle 100%", "Burro di mandorle"]) expect(typicalValues(n).per100.kcal).toBe(620);
    expect(typicalValues("Latte di riso e cocco").name).toBe("Bevanda di riso e cocco");
    expect(typicalValues("Crema di nocciole e cacao")).toBeNull();
    expect(typicalValues("Latte scremato UHT")).toBeNull();
    const cream = { key: "c", optionKey: "o", first: true, name: "Crema di frutta secca 100%", grams: 20, qty: "20 g", printed: { kcal: 500, carbs: 80, protein: 20, fat: 15 } };
    const ref = { food: { id: null, name: "Crema di frutta secca" }, per100: typicalValues(cream.name).per100, estimated: true };
    const sw = foodChange(cream, { skipped: true }, ref);
    expect(kcalText([sw])).toBe("circa −124 kcal");
    // Già salvata senza valori: si completa appena ci sono, senza toccare niente.
    const old = foodChange(cream, { skipped: true }, null);
    expect(kcalText([old])).toBe("calorie non calcolate");
    expect(foodChange({ ...cream, sw: old }, undefined, ref)).toEqual(sw);
    expect(foodChange({ ...cream, sw: old }, undefined, null)).toBe(old);
  });

  it("spuntino senza i grissini: le calorie rimaste tornano con i carboidrati rimasti", () => {
    const printed = { kcal: 294, carbs: 64, protein: 7, fat: 1 };
    const per100 = { kcal: 421, carbs_g: 65.1, protein_g: 11.3, fat_g: 13.9 };
    const before = { name: "Grissini all'acqua", grams: 0, skipped: true, per100, replaces: { name: "Grissini all'acqua", grams: 60, per100 } };
    expect(mealMacros(printed, [before])).toMatchObject({ kcal: 107, carbs: 25, protein: 0, fat: 0 });
    const f = { key: "g", optionKey: "o", name: "Grissini all'acqua", grams: 60, qty: "60 g", printed };
    const sw = foodChange(f, { skipped: true }, { food: { name: "Grissini" }, per100 });
    expect(mealMacros(printed, [sw])).toMatchObject({ kcal: 107, carbs: 25 });
    expect(changesDelta([sw]).kcal).toBe(-187);
  });
});

describe("un piatto al posto del pasto (Nave 24/12, la lasagna a cena)", () => {
  const composto = { items: [{ name: "Lasagna", grams: 300, per100: { kcal: 160, carbs_g: 15, protein_g: 8, fat_g: 7 } }, { name: "Antipasto", grams: null, total: { kcal: 200, carbs: 2, protein: 20, fat: 12 } }], offPlan: { mode: "replace" } };
  const gone = foodChange(food("g2~1"), { skipped: true }, oil);
  const row = choices => ({ kind: "meal", day: "2026-12-24", item_key: "p", item_name: "Pranzo", status: "done", choices, note: "" });
  const only = row({ "@composto": composto }), both = row({ "@composto": composto, "g2~1": { custom: gone } });

  it("vale il piatto, non il piatto più il piano, anche con alimenti segnati «non mangiato»", () => {
    for (const log of [only, both]) {
      const items = buildDay({ content, date: new Date("2026-12-24T14:00:00"), logs: [log] }).items;
      expect(items.find(i => i.kind === "meal").detail).toBe("Lasagna 300 g, Antipasto");
      expect(eatenTotals(items)).toMatchObject({ kcal: 680, carbs: 47, protein: 44, fat: 33 });
      expect(dayChanges(content, [meal], [log])).toMatchObject({ count: 0, replaced: ["Pranzo"], delta: { kcal: -120, missing: 0 } });
    }
  });

  it("il riassunto del giorno dice il piatto e la differenza; un pasto saltato non conta", () => {
    expect(daySummary(daySwaps(content, [meal], [both]))).toBe(`${SUMMARY_PREFIX} −120 kcal. Cambiati: Pranzo`);
    expect(dayChanges(content, [meal], [{ ...only, status: "skipped" }])).toMatchObject({ count: 0, replaced: [] });
    expect(changesLabel({ count: 2, replaced: ["Cena"] })).toBe("Cena: altro al posto del piano · 2 alimenti cambiati");
  });
});

describe("il pasto deciso il giorno prima", () => {
  const times = { [aheadKey("2026-12-24", "p")]: { items: [{ name: "Pinsa", grams: 200, per100: { kcal: 250, carbs_g: 45, protein_g: 8, fat_g: 4 } }], offPlan: { mode: "replace" } } };
  const at = (day, logs = []) => buildDay({ content, times, logs, date: new Date(`${day}T14:00:00`) }).items.find(i => i.kind === "meal");

  it("si vede e si conta al posto del pasto, solo nel suo giorno", () => {
    expect(at("2026-12-24")).toMatchObject({ detail: "Pinsa 200 g", macros: { kcal: 500 }, logged: false, done: true });
    expect(at("2026-12-25").macros.kcal).toBe(800);
    expect(dayChanges(content, [meal], withAhead([], times, "2026-12-24", [meal]))).toMatchObject({ replaced: ["Pranzo"], delta: { kcal: -300 } });
  });

  it("quello che si registra nel diario vince", () => {
    const log = { kind: "meal", day: "2026-12-24", item_key: "p", item_name: "Pranzo", status: "done", choices: {}, note: "" };
    expect(at("2026-12-24", [log]).macros.kcal).toBe(800);
    expect(withAhead([log], times, "2026-12-24", [meal])).toEqual([log]);
  });
});

describe("la giornata vista dal coach (Nave 24/12: troppe righe)", () => {
  const row = (item_key, item_name, x = {}) => ({ kind: "meal", day: "2026-12-24", item_key, item_name, status: "done", choices: {}, note: "", ...x });
  const dinner = { "@composto": { items: [{ name: "Lasagna", grams: 400, per100: { kcal: 200 } }], offPlan: { mode: "replace", aiUsed: true, planned: { kcal: 900 } } } };

  it("totale, pasti toccati e dettaglio; un pasto come da piano non compare", () => {
    const d = dayDetail([
      row(DAY_KEY, "Variazioni della giornata", { note: `Cena della vigilia\n${SUMMARY_PREFIX} −145 kcal. Cambiati: Pranzo, Cena` }),
      row("c", "Colazione"), row("s", "Spuntino", { status: "skipped" }),
      row("p", "Pranzo", { choices: { "g2~1": { custom: foodChange(food("g2~1"), { grams: 5 }, oil) }, g1: { custom: foodChange(food("g1"), { skipped: true }, null) } } }),
      row("s2", "Cena", { status: "open", choices: dinner, note: "Stima del pasto: al posto di «Cena». Lasagna 400 g ≈ 800 kcal" })]);
    expect(d).toMatchObject({ note: "Cena della vigilia", kcal: -145, missing: 1 });
    expect(mealNames(d.meals)).toBe("Spuntino (saltato), Pranzo, Cena");
    expect(d.meals[1].lines).toEqual([{ name: "Olio extravergine", qty: "5 g", was: "Nel piano 10 g" }, { name: "Grissini all'acqua", qty: "tolto", was: "Nel piano 60 g" }]);
    expect(d.meals[2]).toMatchObject({ tag: "Fuori piano", kcal: -100, open: true, ai: true, note: "" });
  });

  it("le note lunghe già salvate si leggono corte", () => {
    expect(shortNote(`Stasera cena\n${SUMMARY_PREFIX} −284 kcal (senza gli alimenti di cui non ho i valori). Colazione: senza Crema 100% (20 g); Pranzo: Pasta 100 g invece di 160 g, senza Burro (5 g); Cena: Lasagna 400 g al posto del pasto del piano`))
      .toEqual({ own: "Stasera cena", summary: "−284 kcal sul piano · Colazione, Pranzo, Cena" });
    expect(shortNote(`${SUMMARY_PREFIX} −45 kcal (1 alimento senza valori). Cambiati: Pranzo`).summary).toBe("−45 kcal sul piano · Pranzo");
    expect(shortNote("Stima del pasto: al posto di «Cena». Lasagna 400 g ≈ 1146 kcal (piano 947 kcal, +199 kcal) · stima con l'IA").summary).toBe("Lasagna 400 g ≈ 1146 kcal (piano 947 kcal, +199 kcal)");
    expect(shortNote("Ho mangiato fuori")).toEqual({ own: "Ho mangiato fuori", summary: "" });
  });
});
