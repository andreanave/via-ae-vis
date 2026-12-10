// Integratori con un prodotto alternativo su due righe, note che vanno a capo e link della nota sull'alimento giusto
// (piano di un atleta del 10/12). Testo finto con la stessa struttura del PDF: il PDF vero non entra nella repository.
import { describe, expect, it } from "vitest";
import { parseFiberPlan } from "../src/lib/fiber/parseFiber.js";

const text = [
  "Piano nutrizionale di", "Atleta Finto",
  "A A A A A A A", "lunedì martedì mercoledì giovedì venerdì sabato domenica",
  "Carb Prot Grassi Calorie", "A Giorni di prova", "100 50 20 800",
  "Colazione 50 30 5 380",
  "Proteine in polvere (Whey) 30g + Latte scremato 150g",
  "https://negozio.example/products/proteine-whey-isolate?_pos=1 (gusto a scelta)",
  "Pranzo 50 20 15 420", "Riso bianco 100g",
  "Note",
  "Caffè. 3 al giorno: 1 colazione,",
  "1 pranzo, 1 spuntino.",
  "INTEGRAZIONE", "TUTTI I GIORNI", "DOPO PRANZO",
  "Creatina: Creatina Prova – Marca Finta - 3 capsule in almeno 300mL di acqua oppure Polvere Prova - Creatina –",
  "Marca Finta - 3g disciolti in almeno 500mL di acqua",
  "Vitamina K2: Vitamina D3 + K2 – Marca Finta - mezza capsula",
].join("\n");

const links = [
  { text: "Creatina Prova – Marca Finta", url: "https://negozio.example/products/creatina-prova?_pos=2" },
  { text: "Polvere Prova - Creatina –", url: "https://negozio.example/products/polvere?variant=1" },
];
const plan = parseFiberPlan({ pages: [{ page: 1, lines: text.split("\n"), links }] });

describe("integratori con alternativa", () => {
  it("unisce la riga che continua e legge il prodotto alternativo con dose e link", () => {
    const c = plan.supplements.find(s => s.name === "Creatina");
    expect(c).toMatchObject({ product: "Creatina Prova", brand: "Marca Finta", dose: { qty: 3, unit: "capsula" },
      instructions: "in almeno 300mL di acqua", url: "https://negozio.example/products/creatina-prova" });
    expect(c.alternatives).toEqual([{ product: "Polvere Prova - Creatina", brand: "Marca Finta", dose: { qty: 3, unit: "g" },
      instructions: "disciolti in almeno 500mL di acqua", url: "https://negozio.example/products/polvere?variant=1" }]);
    expect(c.continues).toBeUndefined();
    expect(plan.notes.join(" ")).not.toMatch(/disciolti/);
  });
  it("una dose a parole resta scritta", () => {
    expect(plan.supplements.find(s => s.name === "Vitamina K2")).toMatchObject({ dose: null, instructions: "mezza capsula" });
  });
  it("una nota che va a capo resta una sola", () => {
    expect(plan.notes).toEqual(["Caffè. 3 al giorno: 1 colazione, 1 pranzo, 1 spuntino."]);
  });
  it("il link nella nota va all'alimento di cui parla", () => {
    const [whey, milk] = plan.dayTypes[0].meals[0].groups;
    expect(whey.options[0].components[0].name).toMatch(/Whey/);
    expect(whey.options[0].notes[0]).toMatch(/proteine-whey/);
    expect(milk.options[0].notes).toEqual([]);
  });
});
