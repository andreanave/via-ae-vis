// Piano Fiber "uguale tutti i giorni" con pranzo e cena che si scambiano (dati finti, stessa struttura del PDF reale).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeGroup, parseFiberPlan } from "../src/lib/fiber/parseFiber.js";
import { dayTypeFor } from "../src/lib/fiber/planDay.js";
import { buildDay, mealTime, suggestSplit } from "../src/lib/dayPlan.js";

const plan = parseFiberPlan(readFileSync("tests/fixtures/fiber-giorno-unico.txt", "utf8"));
const [day] = plan.dayTypes;
const meal = name => day.meals.find(m => m.name === name);
const option = (m, food) => meal(m).groups.flatMap(g => g.options).find(o => o.components[0].name === food);

describe("piano con un solo tipo di giorno", () => {
  it("TUTTI I GIORNI diventa il giorno A, che vale per tutta la settimana", () => {
    expect(plan.dayTypes).toHaveLength(1);
    expect(day).toMatchObject({ key: "A", label: "Tutti i giorni", everyDay: true, totalsCheck: "arrotondamento" });
    expect(day.printed).toEqual({ carbs: 200, protein: 90, fat: 50, kcal: 1610 });
    expect(plan.weekPattern).toEqual(Array(7).fill("A"));
    expect(dayTypeFor(plan, new Date("2027-03-03T12:00:00")).key).toBe("A");
    expect(plan.warnings.map(w => w.code)).not.toContain("settimana_mancante");
    expect(plan.warnings.map(w => w.code)).not.toContain("nessun_giorno");
  });

  it("legge i quattro pasti, anche quello col nome da solo e i totali attaccati alla nota", () => {
    expect(day.meals.map(m => m.name)).toEqual(["Colazione", "Pranzo / Cena", "Spuntino", "Cena / Pranzo"]);
    expect(meal("Cena / Pranzo").printed).toEqual({ carbs: 60, protein: 28, fat: 25, kcal: 575 });
    expect(meal("Cena / Pranzo").notes).toEqual(["Alternative all'olio (equivalenza per 5g): 20g avocado, 30g olive verdi."]);
    expect(describeGroup(meal("Cena / Pranzo").groups[0])).toEqual(["Patate 300g", "Pane integrale 100g"]);
    expect(plan.warnings.map(w => w.code)).not.toContain("riga_ignorata");
  });

  it("pranzo e cena sanno di potersi scambiare", () => {
    expect(meal("Pranzo / Cena").swapWith).toBe(meal("Cena / Pranzo").key);
    expect(meal("Cena / Pranzo").swapWith).toBe(meal("Pranzo / Cena").key);
    expect(meal("Colazione").swapWith).toBeUndefined();
  });

  it("frequenza in mezzo alla nota, quantità andata a capo, URL spezzati", () => {
    expect(option("Pranzo / Cena", "Tonno al naturale")).toMatchObject({ maxPerWeek: 2, notes: ["Peso sgocciolato."] });
    expect(option("Cena / Pranzo", "Uova").maxPerWeek).toBe(1);
    expect(option("Cena / Pranzo", "Uova").notes[0]).toBe("Esempio di prodotto da acquistare: https://www.esempio.it/uova - Uova di categoria A.");
    expect(option("Pranzo / Cena", "Prosciutto crudo magro").maxPerWeek).toBeNull();
    expect(option("Pranzo / Cena", "Pesce bianco magro (merluzzo, nasello, platessa)").components[0]).toMatchObject({ qty: 150, unit: "g" });
    expect(option("Colazione", "Latte parzialmente scremato").notes).toEqual(["Prodotto consigliato: https://www.esempio.it/prodotti/latte?_pos=1&_ref=prova (gusto a scelta)"]);
    expect(option("Colazione", "Yogurt bianco magro").notes).toEqual(["Esempio: https://www.esempio.it/yogurt#bianco / https://www.esempio.it/skyr-bianco"]);
    expect(plan.warnings.map(w => w.code)).not.toContain("quantita_non_letta");
  });
});

describe("orari dei pasti che si scambiano", () => {
  it("conta la prima parola: Pranzo / Cena a pranzo, Cena / Pranzo a cena", () => {
    expect(mealTime(meal("Pranzo / Cena"))).toBe("13:00");
    expect(mealTime(meal("Cena / Pranzo"))).toBe("20:30");
    expect(mealTime({ name: "Spuntino mattutino o pomeridiano" })).toBe("10:30");
  });

  it("gli integratori dopo pranzo e dopo cena seguono i pasti giusti", () => {
    const { items } = buildDay({ content: plan, date: new Date("2027-03-03T08:00:00") });
    const at = name => items.find(i => i.kind === "supplement" && i.name === name).time;
    expect(at("Vitamina C")).toBe("13:00");
    expect(at("Magnesio")).toBe("20:30");
  });

  it("con gli orari scelti dall'atleta lo scambio segue le sue fasce", () => {
    const times = { "meal:pranzo / cena": "20:00", "meal:cena / pranzo": "12:30" };
    const { items } = buildDay({ content: plan, date: new Date("2027-03-03T08:00:00"), times });
    const meals = items.filter(i => i.kind === "meal").map(i => [i.title, i.time]);
    expect(meals).toEqual([["Colazione", "07:30"], ["Spuntino", "10:30"], ["Cena / Pranzo", "12:30"], ["Pranzo / Cena", "20:00"]]);
    expect(items.find(i => i.name === "Magnesio").time).toBe("20:00");
    expect(suggestSplit(3, meals.map(([name, time]) => ({ name, time })))).toEqual(["07:30", "12:30", "20:00"]);
  });
});
