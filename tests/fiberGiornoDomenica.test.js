// Piano Fiber con un giorno a sé chiamato col nome del giorno ("D Domenica"), un riposo scritto "Giorni di riposo
// dall'allenamento", la quantità in biscotti andata a capo e integratori senza prodotto né marca (atleta del 13/12).
// Testo finto con la stessa struttura del PDF: il PDF vero non entra nella repository.
import { describe, expect, it } from "vitest";
import { parseFiberPlan } from "../src/lib/fiber/parseFiber.js";
import { formatQty } from "../src/lib/fiber/planDay.js";

const text = [
  "Piano nutrizionale di", "Atleta Finto",
  "A A B A B A C", "lunedì martedì mercoledì giovedì venerdì sabato domenica",
  "Carb Prot Grassi Calorie", "A Giorni di allenamento parte alta", "100 50 20 800",
  "Colazione 50 10 5 300", "Riso bianco 50g + Gallette di mais 3",
  "biscotti",
  "Pranzo 50 40 15 500", "Riso bianco 50g", "+ Uova 2 grandi",
  "Carb Prot Grassi Calorie", "B Giorni di riposo dall'allenamento", "60 40 10 500",
  "Pranzo 60 40 10 500", "Riso bianco 60g",
  "Carb Prot Grassi Calorie", "C Domenica", "70 30 10 450",
  "Pranzo 70 30 10 450", "Riso bianco 70g",
  "Note",
  "INTEGRAZIONE", "TUTTI I GIORNI", "DOPO CENA",
  "Omega 3: 3 capsule",
  "Magnesio: 1 capsula, con un bicchiere d'acqua",
].join("\n");

const plan = parseFiberPlan({ pages: [{ page: 1, lines: text.split("\n") }] });
const day = k => plan.dayTypes.find(d => d.key === k);

describe("piano con la domenica a sé", () => {
  it("legge il giorno col nome della settimana come tipo di giorno separato", () => {
    expect(plan.dayTypes.map(d => d.key)).toEqual(["A", "B", "C"]);
    expect(day("C")).toMatchObject({ label: "Domenica", printed: { kcal: 450 } });
    expect(day("C").meals.map(m => m.name)).toEqual(["Pranzo"]);
    expect(day("B").meals).toHaveLength(1);
    expect(plan.warnings.filter(w => w.code === "giorno_mancante")).toEqual([]);
  });
  it("«riposo dall'allenamento» è un giorno di riposo", () => {
    expect(day("A").training).toBe(true);
    expect(day("B").training).toBe(false);
  });
  it("ricompone la quantità in biscotti andata a capo", () => {
    const c = day("A").meals[0].groups.flatMap(g => g.options[0].components).find(x => x.name === "Gallette di mais");
    expect(c).toMatchObject({ qty: 3, unit: "biscotto" });
    expect(formatQty(c)).toBe("3 biscotti");
    expect(plan.warnings.filter(w => w.code === "quantita_non_letta")).toEqual([]);
  });
  it("integratori con la sola dose", () => {
    const [omega, magnesio] = plan.supplements;
    expect(omega).toMatchObject({ name: "Omega 3", product: null, dose: { qty: 3, unit: "capsula" }, schedule: "daily", moment: "Dopo cena" });
    expect(magnesio).toMatchObject({ product: null, dose: { qty: 1, unit: "capsula" }, instructions: "con un bicchiere d'acqua" });
  });
});
