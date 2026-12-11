// Assistente cucina: rese crudo/cotto, meal prep, lista della spesa e promemoria della sera. Piano finto.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseFiberPlan } from "../src/lib/fiber/parseFiber.js";
import { cookedFromRaw, foodKey, learnYield, rawFromCooked, yieldFor } from "../src/lib/kitchen/yields.js";
import { habitChoices, planDays } from "../src/lib/kitchen/planDays.js";
import { buildPrep, cookableMeals, portionCooked, portionsFor, prepStatus } from "../src/lib/kitchen/mealPrep.js";
import { aisleOf, buildShopping, formatBuy, manualItem, mergeShopping, shoppingText } from "../src/lib/kitchen/shopping.js";
import { tomorrowTasks } from "../src/lib/kitchen/tomorrow.js";

const content = parseFiberPlan(readFileSync("tests/fixtures/fiber-finto.txt", "utf8"), { fileName: "3-Prova-Alimentazione-da-2-Marzo-27.pdf" });
// Piano finto: A B A B A A B da lunedì. Il 1° marzo 2027 è un lunedì.
const MON = "2027-03-01";

describe("rese crudo e cotto", () => {
  it("riconosce gli alimenti da cuocere e ignora quelli pronti", () => {
    expect(yieldFor("Riso basmati").factor).toBe(2.8);
    expect(yieldFor("Petto di pollo").method).toBe("piastra");
    expect(yieldFor("Pasta integrale").factor).toBe(2.1);
    expect(yieldFor("Yogurt bianco magro")).toBeNull();
    expect(yieldFor("Tonno al naturale")).toBeNull();
    expect(yieldFor("Fagiolini").label).toBe("Ortaggi");
    expect(yieldFor("Ceci secchi").soak).toBe(true);
  });

  it("converte in tutte e due le direzioni, arrotondando come in cucina", () => {
    expect(cookedFromRaw(90, 2.8)).toBe(250);
    expect(rawFromCooked(250, 2.8)).toBe(90);
    expect(cookedFromRaw(10, 0.75)).toBe(8);
  });

  it("la resa pesata dall'atleta vince su quella standard e si affina con le pesate", () => {
    const first = learnYield(null, 300, 780);
    expect(first).toMatchObject({ factor: 2.6, samples: 1 });
    const personal = [{ food_key: foodKey("Riso basmati"), method: "bollito", ...first }];
    expect(yieldFor("Riso basmati", null, personal)).toMatchObject({ factor: 2.6, source: "tua" });
    const second = learnYield(first, 300, 840);
    expect(second.factor).toBeCloseTo(2.7, 2);
    expect(learnYield(null, 100, 1000)).toBeNull();
  });
});

describe("meal prep", () => {
  it("propone i pasti con qualcosa da cuocere", () => {
    const meals = cookableMeals(content);
    expect(meals.find(m => m.name === "Pranzo").cook).toBe(true);
    expect(meals.find(m => m.name === "Spuntino pomeriggio").cook).toBe(false);
  });

  it("somma i crudi di più giorni e calcola il cotto di ogni porzione dal peso totale", () => {
    // Lun A, Mar B, Mer A: pranzo A pasta 100 + pollo 140, pranzo B quinoa 80 + salmone 120.
    const { items, extras } = buildPrep({ content, start: MON, days: 3, meals: ["Pranzo"] });
    const pasta = items.find(i => i.name === "Pasta integrale");
    expect(pasta.rawTotal).toBe(200);
    expect(pasta.portions.map(p => p.day)).toEqual(["2027-03-01", "2027-03-03"]);
    expect(items.find(i => i.name === "Quinoa").rawTotal).toBe(80);
    expect(extras.find(e => e.name === "Olio di oliva extra-vergine").qty).toBe(20);
    expect(portionCooked(pasta, pasta.portions[0])).toBeNull(); // niente stime finché il cotto non è pesato
    pasta.cookedTotal = 450;
    expect(portionCooked(pasta, pasta.portions[0])).toBe(225);
    const prep = { start_day: MON, cooked_on: MON, items };
    expect(portionsFor(prep, "2027-03-03", "A.pranzo").map(p => p.name)).toEqual(["Pasta integrale", "Petto di pollo"]);
  });

  it("usa le abitudini dal diario: se a pranzo prendi il farro, cucina il farro", () => {
    const habits = habitChoices([
      { kind: "meal", status: "done", day: "2027-02-22", choices: { "A.pranzo.1": "A.pranzo.1.2" } },
      { kind: "meal", status: "done", day: "2027-02-24", choices: { "A.pranzo.1": "A.pranzo.1.2" } },
      { kind: "meal", status: "done", day: "2027-02-26", choices: { "A.pranzo.1": "A.pranzo.1.1" } },
    ]);
    const { items } = buildPrep({ content, start: MON, days: 1, meals: ["Pranzo"], habits });
    expect(items.map(i => i.name)).toContain("Farro");
    expect(items.map(i => i.name)).not.toContain("Pasta integrale");
  });

  it("conta le porzioni mangiate e avvisa di congelare quelle oltre i giorni di frigo", () => {
    const { items } = buildPrep({ content, start: MON, days: 5, meals: ["Pranzo"] });
    const prep = { start_day: MON, cooked_on: "2027-02-28", items };
    const s = prepStatus(prep, [{ kind: "meal", status: "done", day: MON, item_key: "A.pranzo" }], MON);
    expect(s.total).toBe(5);
    expect(s.left).toBe(4);
    // Salmone del martedì sta 2 giorni: ok. Pollo del venerdì (5 giorni dopo) va congelato.
    expect(s.freeze.map(m => m.day)).toContain("2027-03-05");
  });
});

describe("lista della spesa", () => {
  it("somma gli alimenti della settimana e li divide per reparto", () => {
    const items = buildShopping({ content, start: MON, days: 7 });
    const by = name => items.find(i => i.name === name);
    // Pranzo A x4 (lun, mer, ven, sab): pasta 100 g ciascuno.
    expect(by("Pasta integrale").qty).toBe(400);
    expect(by("Pasta integrale").aisle).toBe("cereali");
    expect(by("Petto di pollo").aisle).toBe("carne");
    expect(by("Uova").text).toBe("8 grandi");
    expect(by("Omega 3").aisle).toBe("integratori");
    expect(formatBuy(1250, "g")).toBe("1,25 kg");
    expect(formatBuy(87.5, "g")).toBe("88 g");
  });

  it("salta i pasti fuori casa e tiene le spunte quando si rigenera", () => {
    const all = buildShopping({ content, start: MON, days: 7 });
    const noLunch = buildShopping({ content, start: MON, days: 7, skip: new Set(["pranzo"]) });
    expect(noLunch.find(i => i.name === "Pasta integrale")).toBeUndefined();
    const saved = all.map(i => ({ ...i, checked: i.name === "Riso basmati" }));
    saved.push(manualItem("Caffè", 1));
    const merged = mergeShopping(saved, noLunch);
    expect(merged.find(i => i.name === "Riso basmati").checked).toBe(true);
    expect(merged.find(i => i.manual).name).toBe("Caffè");
    expect(aisleOf("Caffè")).toBe("dispensa");
    const text = shoppingText(merged);
    expect(text).toContain("DISPENSA");
    expect(text).not.toContain("Riso basmati");
  });
});

describe("stasera per domani", () => {
  it("non ripete il piano: senza meal prep né legumi secchi non c'è niente da fare", () => {
    expect(tomorrowTasks({ content, day: MON })).toEqual([]);
  });

  it("ricorda il freezer solo per le porzioni del meal prep che erano da congelare", () => {
    const { items } = buildPrep({ content, start: MON, days: 1, meals: ["Pranzo"] });
    expect(tomorrowTasks({ content, day: MON, preps: [{ start_day: MON, cooked_on: MON, items }] })).toEqual([]);
    const old = tomorrowTasks({ content, day: MON, preps: [{ start_day: "2027-02-24", cooked_on: "2027-02-24", items }] });
    expect(old).toHaveLength(1);
    expect(old[0]).toMatchObject({ kind: "freezer", title: "Sposta dal freezer al frigo" });
    expect(old[0].detail).toContain("pranzo di domani");
  });

  it("ricorda l'ammollo dei legumi secchi del piano, non se sono già cotti nel meal prep", () => {
    const withCeci = structuredClone(content);
    const meal = withCeci.dayTypes.find(d => d.key === "A").meals.find(m => /pranzo/i.test(m.name));
    meal.groups = [{ key: "leg", title: "Proteine", options: [{ key: "c", components: [{ name: "Ceci secchi", qty: 80, unit: "g" }] }] }];
    const tasks = tomorrowTasks({ content: withCeci, day: MON });
    expect(tasks).toHaveLength(1);
    expect(tasks[0].kind).toBe("soak");
    expect(tasks[0].detail).toContain("Ceci secchi 80 g per pranzo");
    const ready = [{ start_day: MON, cooked_on: MON, items: [{ name: "Ceci secchi", fridgeDays: 4, portions: [{ day: MON, mealKey: meal.key, mealName: meal.name, raw: 80 }] }] }];
    expect(tomorrowTasks({ content: withCeci, day: MON, preps: ready })).toEqual([]);
  });

  it("planDays segue la settimana del piano", () => {
    expect(planDays(content, MON, 7).map(d => d.dayType.key).join("")).toBe("ABABAAB");
  });
});
