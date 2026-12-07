// Giornata dell'atleta: ordine per orario, pasto del momento, integratori e frequenze.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseFiberPlan } from "../src/lib/fiber/parseFiber.js";
import { OTHER_DAY, buildDay, counterpart, effectiveMeal, mealSummary, mealTime, mealTimeKey, pickNow, suggestSplit, supplementReminders, timesChosen, toMinutes, weekStart } from "../src/lib/dayPlan.js";

const content = parseFiberPlan(readFileSync("tests/fixtures/fiber-finto.txt", "utf8"), { fileName: "3-Prova-Alimentazione-da-2-Marzo-27.pdf" });
const monday = new Date("2027-03-08T09:00:00"); // giorno A nel piano finto
const at = (h, m = 0) => { const d = new Date(monday); d.setHours(h, m); return d; };
const training = { kind: "training", label: "Allenamento · A", to: "/allenamento" };
const checkin = { morning: { enabled: true, done: true }, evening: { enabled: true, done: false }, weekly: { enabled: false } };

describe("giornata", () => {
  const { dayType, items } = buildDay({ content, date: monday, training, checkin });

  it("usa il tipo di giorno del piano e mette tutto in ordine di orario", () => {
    expect(dayType.key).toBe("A");
    const minutes = items.map(i => toMinutes(i.time));
    expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
    expect(items[0].id).toBe("checkin:morning");
    expect(items.some(i => i.kind === "training")).toBe(true);
    expect(items.at(-1).kind === "checkin" || items.at(-1).kind === "supplement").toBe(true);
  });

  it("ogni pasto ha orario, riassunto e macro stampati", () => {
    const meals = items.filter(i => i.kind === "meal");
    expect(meals.length).toBe(dayType.meals.filter(m => !/intra/i.test(m.name) || true).length);
    for (const m of meals) { expect(m.detail.length).toBeGreaterThan(0); expect(m.macros?.kcal).toBeGreaterThan(0); }
  });

  it("le fasce orarie dell'atleta hanno la precedenza", () => {
    const meal = dayType.meals[0];
    expect(mealTime(meal, { [mealTimeKey(meal)]: "06:45" })).toBe("06:45");
    const { items: mine } = buildDay({ content, date: monday, training, times: { [mealTimeKey(meal)]: "06:45" } });
    expect(mine[0].id).toBe(`meal:${meal.key}`);
  });

  it("i pasti registrati risultano fatti e il riassunto segue l'alternativa scelta", () => {
    const meal = dayType.meals.find(m => m.groups.some(g => g.options.length > 1));
    const group = meal.groups.find(g => g.options.length > 1);
    const logs = [{ kind: "meal", item_key: meal.key, status: "done", choices: { [group.key]: group.options[1].key } }];
    const { items: done } = buildDay({ content, date: monday, logs });
    const item = done.find(i => i.id === `meal:${meal.key}`);
    expect(item.done).toBe(true);
    expect(item.detail).toBe(mealSummary(meal, logs[0].choices));
    expect(item.detail).toContain(group.options[1].components[0].name);
  });

  it("con una sostituzione le kcal del pasto vengono ricalcolate", () => {
    const meal = dayType.meals.find(m => m.printed?.kcal);
    const group = meal.groups[0];
    const custom = { name: "Pane integrale", grams: 100, per100: { kcal: 250, carbs_g: 50, protein_g: 8, fat_g: 2 },
      replaces: { name: "Riso", grams: 100, per100: { kcal: 350, carbs_g: 78, protein_g: 7, fat_g: 1 } } };
    const logs = [{ kind: "meal", item_key: meal.key, status: "done", choices: { [group.key]: { custom } } }];
    const item = buildDay({ content, date: monday, logs }).items.find(i => i.id === `meal:${meal.key}`);
    expect(item.macros.kcal).toBe(Math.round(meal.printed.kcal - 100));
    expect(item.macros.changed).toBe(true);
  });

  it("il pasto dell'altro giorno fatto oggi prende il posto di quello con lo stesso nome", () => {
    const pranzoA = dayType.meals.find(m => m.name === "Pranzo");
    const dayB = content.dayTypes.find(d => d.key === "B");
    const pranzoB = dayB.meals.find(m => m.name === "Pranzo");
    expect(counterpart(dayType, pranzoB)).toBe(pranzoA);
    expect(counterpart(dayType, { name: "Merenda notturna" })).toBeNull();
    expect(effectiveMeal(content, pranzoA, {})).toBe(pranzoA);
    expect(effectiveMeal(content, pranzoA, { [OTHER_DAY]: "B" })).toBe(pranzoB);
    const logs = [{ kind: "meal", item_key: pranzoA.key, status: "done", choices: { [OTHER_DAY]: "B" } }];
    const item = buildDay({ content, date: monday, logs }).items.find(i => i.id === `meal:${pranzoA.key}`);
    expect(item.detail).toBe(`Dal giorno B: ${mealSummary(pranzoB, {})}`);
    expect(item.macros).toEqual(pranzoB.printed);
  });

  it("senza seduta oggi l'intra-workout sparisce", () => {
    const rest = buildDay({ content, date: monday, training: { kind: "rest" } }).items;
    expect(rest.some(i => /intra/i.test(i.title))).toBe(false);
    expect(rest.some(i => i.kind === "training")).toBe(false);
  });
});

describe("pasti dati per fatti", () => {
  it("passato l'orario il pasto conta come mangiato, se non è segnato saltato", () => {
    const { items } = buildDay({ content, date: monday, now: at(14) });
    const meals = items.filter(i => i.kind === "meal");
    expect(meals.filter(i => toMinutes(i.time) <= 14 * 60).every(i => i.done)).toBe(true);
    expect(meals.filter(i => toMinutes(i.time) > 14 * 60).some(i => i.done)).toBe(false);
    const first = meals[0];
    const logs = [{ kind: "meal", item_key: first.meal.key, status: "skipped", choices: {}, note: "fuori casa" }];
    const again = buildDay({ content, date: monday, now: at(14), logs }).items.find(i => i.id === first.id);
    expect(again.done).toBe(false);
    expect(again.skipped).toBe(true);
    expect(again.edited).toBe(true);
  });
});

describe("promemoria integratori", () => {
  it("divide gli integratori in da prendere, più tardi e presi", () => {
    const sups = [
      { kind: "supplement", id: "a", time: "08:00", done: false },
      { kind: "supplement", id: "b", time: "12:20", done: false },
      { kind: "supplement", id: "c", time: "23:00", done: false },
      { kind: "supplement", id: "d", time: "07:30", done: true },
      { kind: "meal", id: "m", time: "08:00", done: false },
    ];
    const r = supplementReminders(sups, at(12));
    expect(r.due.map(s => s.id)).toEqual(["a", "b"]);
    expect(r.due[0].late).toBe(240);
    expect(r.later.map(s => s.id)).toEqual(["c"]);
    expect(r.taken.map(s => s.id)).toEqual(["d"]);
    expect(r.total).toBe(4);
  });
});

describe("adesso", () => {
  const { items } = buildDay({ content, date: monday, training, checkin });
  it("propone la prima cosa non fatta da quest'ora in poi, mai un integratore", () => {
    const now = pickNow(items, at(12, 30));
    expect(now.kind).not.toBe("supplement");
    expect(toMinutes(now.time)).toBeGreaterThanOrEqual(11 * 60 + 30);
  });
  it("a tarda sera resta il check-out serale", () => {
    expect(pickNow(items, at(23, 50)).id).toBe("checkin:evening");
  });
  it("niente da proporre se è tutto fatto", () => {
    expect(pickNow(items.map(i => ({ ...i, done: true })), at(12))).toBeNull();
  });
});

describe("frequenze consigliate", () => {
  it("conta i giorni in cui un'opzione è stata scelta in settimana", () => {
    const logs = [
      { day: "2027-03-08", status: "done", choices: { g1: "tonno" } },
      { day: "2027-03-09", status: "skipped", choices: { g1: "tonno" } },
      { day: "2027-03-10", status: "done", choices: { g1: "pollo" } },
    ];
    expect(timesChosen("tonno", logs)).toEqual(["2027-03-08"]);
    expect(weekStart("2027-03-11")).toBe("2027-03-08");
    expect(weekStart("2027-03-14")).toBe("2027-03-08");
  });
});

describe("riassunto del pasto con una sostituzione", async () => {
  const { mealSummary } = await import("../src/lib/dayPlan.js");
  it("mostra l'alimento scelto dall'atleta", () => {
    const meal = { groups: [{ key: "g1", options: [{ key: "o1", components: [{ name: "Pasta", qty: 80, unit: "g" }] }] }] };
    expect(mealSummary(meal, { g1: { custom: { name: "Pane integrale", grams: 95 } } })).toBe("Pane integrale 95 g");
  });
});

// Revisione 5/12 sera: Home e Nutrizione usano lo stesso totale (sostituzioni, saltati, presunti).
describe("totale dei pasti dati per fatti", async () => {
  const { eatenTotals } = await import("../src/lib/dayPlan.js");
  const { dayType } = buildDay({ content, date: monday });
  const pranzo = dayType.meals.find(m => m.name === "Pranzo");
  const custom = { name: "Pane integrale", grams: 100, per100: { kcal: 350, carbs_g: 50, protein_g: 8, fat_g: 2 },
    replaces: { name: "Pasta integrale", grams: 100, per100: { kcal: 250, carbs_g: 60, protein_g: 12, fat_g: 2 } } };
  const total = (logs, h, m = 0) => eatenTotals(buildDay({ content, date: monday, now: at(h, m), logs }).items);

  it("conta il pasto con la sostituzione, non il valore stampato", () => {
    const base = total([], 13, 30).kcal;
    const logs = [{ kind: "meal", item_key: pranzo.key, status: "done", choices: { [pranzo.groups[0].key]: { custom } } }];
    expect(total(logs, 13, 30).kcal).toBe(base + 100);
  });
  it("un pasto saltato vale zero e uno non ancora passato non conta", () => {
    const before = total([], 12, 59);
    const after = total([], 13, 0);
    expect(after.kcal - before.kcal).toBe(Number(pranzo.printed.kcal));
    expect(total([{ kind: "meal", item_key: pranzo.key, status: "skipped", choices: {} }], 13, 30).kcal).toBe(before.kcal);
  });
  it("distingue i pasti presunti da quelli registrati", () => {
    const t = total([{ kind: "meal", item_key: pranzo.key, status: "done", choices: {} }], 13, 30);
    expect(t.meals).toBeGreaterThan(t.assumed);
    expect(total([], 13, 30).assumed).toBe(total([], 13, 30).meals);
  });
});

describe("integratori divisi e per l'allenamento (prove iPhone 5/12 sera)", () => {
  const content = {
    weekPattern: ["A", "A", "A", "A", "A", "A", "A"],
    dayTypes: [{ key: "A", label: "Allenamento", meals: [{ key: "c", name: "Colazione", groups: [] }, { key: "p", name: "Pranzo", groups: [] }, { key: "s", name: "Cena", groups: [] }] }],
    supplements: [
      { name: "Creatina", dose: { qty: 3, unit: "capsula" }, moment: "a colazione" },
      { name: "EAA", dose: { qty: 1, unit: "misurino" }, moment: "durante l'allenamento" },
    ],
  };
  const date = new Date("2026-12-07T09:00:00");
  it("una dose divisa in tre diventa tre righe con un terzo ciascuna", () => {
    const items = buildDay({ content, date, times: { "split:Creatina": ["07:30", "13:00", "20:30"] } }).items.filter(i => i.name === "Creatina");
    expect(items.map(i => [i.time, i.dose, i.supplementKey])).toEqual([["07:30", "1 capsula", "Creatina#1"], ["13:00", "1 capsula", "Creatina#2"], ["20:30", "1 capsula", "Creatina#3"]]);
  });
  it("una dose già presa intera resta spuntata se la divido dopo, e si toglie dalla stessa riga (revisione 6/12)", () => {
    const logs = [{ kind: "supplement", item_key: "Creatina", status: "done" }];
    const split = buildDay({ content, date, logs, times: { "split:Creatina": ["07:30", "13:00", "20:30"] } }).items.filter(i => i.name === "Creatina");
    expect(split.map(i => [i.done, i.logKey])).toEqual([[true, "Creatina"], [true, "Creatina"], [true, "Creatina"]]);
    expect(split[0].detail).toMatch(/già presa intera/);
    const back = buildDay({ content, date, logs: [{ kind: "supplement", item_key: "Creatina#1", status: "done" }] }).items.find(i => i.name === "Creatina");
    expect(back.done).toBe(false);
    expect(back.detail).toMatch(/una parte già presa/);
  });
  it("l'intra-workout non è un promemoria e sparisce nei giorni senza seduta", () => {
    const day = buildDay({ content, date, training: { kind: "training", label: "A" } });
    expect(day.items.find(i => i.name === "EAA")?.workout).toBe(true);
    expect(supplementReminders(day.items, new Date("2026-12-07T23:00:00")).due.map(i => i.name)).toEqual(["Creatina"]);
    expect(buildDay({ content, date, training: { kind: "rest" } }).items.some(i => i.name === "EAA")).toBe(false);
  });
  it("l'orario scelto dall'atleta per un integratore vince su quello del piano (Nave 7/12)", () => {
    const at = times => buildDay({ content, date, times, training: { kind: "training", label: "A" } }).items;
    expect(at({}).find(i => i.name === "Creatina").time).toBe("07:30");
    expect(at({ "supp:Creatina": "09:15" }).find(i => i.name === "Creatina").time).toBe("09:15");
    // Un valore rotto non conta; l'integratore dell'allenamento resta legato alla seduta.
    expect(at({ "supp:Creatina": "boh" }).find(i => i.name === "Creatina").time).toBe("07:30");
    expect(at({ "supp:EAA": "06:00" }).find(i => i.name === "EAA").time).not.toBe("06:00");
    // Se la dose è divisa, contano gli orari delle parti.
    expect(at({ "supp:Creatina": "09:15", "split:Creatina": ["08:00", "20:00"] }).filter(i => i.name === "Creatina").map(i => i.time)).toEqual(["08:00", "20:00"]);
  });
  it("orari proposti: colazione, pranzo e cena", () => {
    expect(suggestSplit(3, [{ name: "Colazione", time: "08:00" }, { name: "Pranzo", time: "13:30" }, { name: "Cena", time: "21:00" }])).toEqual(["08:00", "13:30", "21:00"]);
    const meals = [{ name: "Colazione", time: "08:00" }, { name: "Pranzo", time: "13:30" }, { name: "Cena", time: "21:00" }];
    // Le note del piano comandano: "dopo l'allenamento e prima di dormire".
    expect(suggestSplit(2, meals, { name: "Creatina", instructions: "metà dopo l'allenamento e metà prima di dormire" }, "18:30")).toEqual(["18:30", "23:00"]);
    expect(suggestSplit(3, meals, { name: "Creatina", moment: "a colazione e a cena" })).toEqual(["08:00", "13:30", "21:00"]);
    expect(suggestSplit(2, meals, { name: "Creatina", moment: "pranzo" })).toEqual(["08:00", "13:30"]);
  });
});
