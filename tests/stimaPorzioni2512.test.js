// Pranzo di Natale scritto a parole (Nave 25/12): piatti, fette e pezzi si moltiplicano, il vino resta vino.
import { describe, expect, it } from "vitest";
import { applyRefine, buildRefineMessages, cleanItems, cleanPer100, validateEstimate } from "../supabase/functions/_shared/mealAi.js";
import { readCount } from "../supabase/functions/_shared/portions.js";
import { itemMacros, localParse, resolveItems, totals } from "../src/lib/offPlan.js";

const TEXT = "due peperoni in bagna cauda, un pugnetto di funghi chiodini, due piatti di agnolotti di carne in brodo, "
  + "mezzo piatto di brasato al vino rosso, una decina di grissini e due fette di panettone pere e cioccolato, un bicchiere di vino rosso";
const row = (name, catalog_query, grams, quantity_label, state, kcal, carbs_g, protein_g, fat_g, quantity_source = "estimated") =>
  ({ name, catalog_query, grams, quantity_label, quantity_source, state, confidence: "medium", per100: { kcal, carbs_g, protein_g, fat_g } });
// Risposta vera del modello del 25/12 (stesso testo, istruzioni di prima).
const REPLY = { items: [
  row("Peperoni in bagna cauda", "peperoni bagna cauda", 200, "2 peperoni", "prepared", 150, 8, 2, 13),
  row("Funghi chiodini", "funghi chiodini", 50, "un pugnetto", "cooked", 35, 3, 2, 0.5),
  row("Agnolotti di carne in brodo", "agnolotti carne brodo", 350, "due piatti", "prepared", 180, 22, 8, 7),
  row("Brasato al vino rosso", "brasato al vino", 150, "mezzo piatto", "cooked", 250, 5, 22, 16),
  row("Grissini", "grissini", 30, "una decina", "raw", 380, 70, 8, 5),
  row("Panettone pere e cioccolato", "panettone", 120, "due fette", "prepared", 360, 50, 6, 14),
  row("Vino rosso", "vino rosso", 150, "un bicchiere", null, 85, 2.6, 0.1, 0, "standard"),
] };
const food = (id, name, kcal, carbs_g, protein_g, fat_g, source = "crea", state = null) => ({ id, version_id: `v${id}`, name, kcal, carbs_g, protein_g, fat_g, source, state, status: "verified" });
const CATALOG = [
  food("1", "Aceto di vino rosso", 20.6, 0, 0.25, 0, "ciqual"), food("2", "Bevanda alcolica, Vino da pasto rosso", 75, 0, 0, 0),
  food("3", "Grissini", 421, 65.1, 11.3, 13.9), food("4", "Panettone", 337, 56.2, 6.4, 10.7),
  food("5", "Lievito di birra, compresso", 70, 1.1, 12.1, 0.4), food("6", "Bevanda alcolica, Birra chiara", 34, 3.5, 0.2, 0),
  food("7", "Caffè tostato", 287, 28.5, 10.4, 15.4), food("8", "Patate, al forno", 91.4, 18, 2.5, 0.1, "ciqual", "cooked"),
];
const search = async q => CATALOG.filter(f => q.toLowerCase().split(" ").every(w => f.name.toLowerCase().includes(w)));
const one = (it, opts) => validateEstimate({ items: [it] }, opts).items[0].grams;

describe("il pranzo di Natale", () => {
  it("con la stessa risposta del modello il totale sta tra 2.300 e 2.800 kcal (prima circa 1.880)", async () => {
    const est = validateEstimate(REPLY, { text: TEXT });
    expect(est.items.map(i => i.grams)).toEqual([200, 50, 500, 150, 70, 180, 150]);
    const items = await resolveItems(est.items, search);
    expect(items.at(-1).foodId).toBe("2");
    expect(totals(items).kcal).toBeGreaterThan(2300);
    expect(totals(items).kcal).toBeLessThan(2800);
  });

  it("anche senza IA piatti, fette e pezzi si contano", () => {
    expect(localParse(TEXT).map(i => [i.grams, i.quantity_label])).toEqual([[200, "2 porzioni"], [40, "1 manciata"], [500, "2 piatti"], [80, "metà piatto"],
      [70, "10 pezzi"], [180, "2 fette"], [125, "1 bicchiere"]]);
  });
});

describe("pezzi e piatti", () => {
  it("legge i numeri a parole", () => {
    const n = t => readCount(t)?.count ?? null;
    expect(["due piatti", "una decina", "un paio di fette", "mezzo piatto", "un'insalata", "2 e mezzo", "un piatto e mezzo"].map(n)).toEqual([2, 10, 2, 0.5, 1, 2.5, 1]);
    expect(["1/2 pizza", "2-3 fette", "qualche fetta", "seitan", "unica porzione"].map(n)).toEqual([null, null, null, null, null]);
  });

  it("non tocca ciò che è pesato, piccolo, a crudo, un trancio, già giusto o visto in foto", () => {
    const pasta = g => row("Pasta al pomodoro", "pasta", g, "2 piatti", "prepared", 150, 25, 5, 3);
    expect(one(pasta(280))).toBe(560);
    expect(one(pasta(500))).toBe(500);
    expect(one(pasta(160), { text: "due piatti di pasta da 80 g" })).toBe(160);
    expect(one(pasta(280), { text: "due piatti di pasta e 30 g di grana" })).toBe(560);
    expect(one(pasta(280), { photos: 1 })).toBe(280);
    expect(one(pasta(280), { answers: [{ question: "Porzioni?", answer: "Piccole" }] })).toBe(280);
    expect(one({ ...pasta(160), state: "raw" })).toBe(160);
    expect(one(row("Pasta", "pasta", 80, "1 piatto", null, 350, 72, 12, 1.5))).toBe(80);
    expect(one(row("Pizza margherita", "pizza", 120, "1 trancio", "prepared", 250, 32, 10, 9))).toBe(120);
    expect(one(row("Panettone", "panettone", 40, "1 fetta piccola", null, 340, 56, 6, 11))).toBe(40);
  });
});

describe("alcol e catalogo", () => {
  it("le calorie dell'alcol sono ammesse solo per le bevande alcoliche", () => {
    expect(cleanPer100({ kcal: 85, carbs_g: 2.6, protein_g: 0.1, fat_g: 0 }, "Vino rosso")?.kcal).toBe(85);
    expect(cleanPer100({ kcal: 85, carbs_g: 2.6, protein_g: 0.1, fat_g: 0 }, "Succo")).toBeNull();
    expect(cleanPer100({ kcal: 900, carbs_g: 2, protein_g: 0, fat_g: 0 }, "Vino rosso")).toBeNull();
  });

  it("vino, birra e caffè non diventano aceto, lievito e caffè in grani; le patate condite tengono la stima", async () => {
    const it = (catalog_query, kcal) => ({ name: catalog_query, catalog_query, grams: 100, state: null, per100: kcal === null ? null : { kcal, carbs_g: 1, protein_g: 0, fat_g: 0 } });
    const r = await resolveItems([it("vino rosso", null), it("birra", 43), it("caffè", 2), it("caffè", null), { ...it("patate al forno", 160), state: "cooked" }], search);
    expect(r.map(i => i.foodId)).toEqual(["2", "6", null, null, null]);
    expect(r[2]).toMatchObject({ source: "ai" });
    expect(itemMacros(r[4]).kcal).toBe(160);
    expect(r[4].alternatives.map(f => f.id)).toEqual(["8"]);
  });
});

describe("domande prima, valori alla fine", () => {
  const first = validateEstimate({ items: [
    row("Coca-Cola", "cola", 330, "1 lattina", null, 42, 10.6, 0, 0), row("Brasato", "brasato", 150, "mezzo piatto", "cooked", 220, 4, 22, 13),
    row("Pane", "pane", 60, "2 fette", null, 270, 55, 9, 1),
  ] }).items;
  const answers = [{ question: "Normale o Zero?", answer: "Zero" }];

  it("al fornitore vanno l'elenco e le risposte, senza foto", () => {
    const m = buildRefineMessages({ text: "coca e brasato", items: cleanItems(first), answers });
    expect(typeof m[1].content).toBe("string");
    expect(m[1].content).toContain("1. {\"name\":\"Coca-Cola\"");
    expect(m[1].content).toContain("- Normale o Zero?: Zero");
  });

  it("cambia, toglie e aggiunge solo ciò che le risposte toccano; il resto è identico", () => {
    const r = applyRefine(first, JSON.stringify({ items: [
      { n: 1, name: "Cola zero", catalog_query: "cola zero", grams: 330, per100: { kcal: 0, carbs_g: 0, protein_g: 0, fat_g: 0 } },
      { n: 3, grams: 0 }, { name: "Polenta", catalog_query: "polenta", grams: 150, state: "cooked", per100: { kcal: 70, carbs_g: 15, protein_g: 2, fat_g: 0.3 } }, { n: 9, grams: 500 },
    ] }));
    expect(r.items.map(i => [i.name, i.grams, i.per100.kcal])).toEqual([["Cola zero", 330, 0], ["Brasato", 150, 220], ["Polenta", 150, 70]]);
    expect(r.items[1]).toEqual(first[1]);
    expect(r.clarifications).toEqual([]);
  });

  it("valori impossibili non rovinano la prima stima, risposta rotta è un errore, niente da cambiare va bene", () => {
    expect(applyRefine(first, { items: [{ n: 2, grams: -4, per100: { kcal: 900, carbs_g: 1, protein_g: 1, fat_g: 1 } }] }).items[1]).toMatchObject({ grams: 150, per100: { kcal: 220 } });
    expect(applyRefine(first, "non so").error).toBe("malformed");
    expect(applyRefine(first, { items: [] }).items).toEqual(first);
    expect(cleanItems("x")).toBeNull();
  });
});
