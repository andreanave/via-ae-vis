// Integratori "GIORNI ALTERNI o 4 GIORNI FISSI (...)" e istruzioni tra parentesi quadre che vanno a capo
// (piano di un atleta del 13/12). Testo finto con la stessa struttura del PDF: il PDF vero non entra nella repository.
import { describe, expect, it } from "vitest";
import { parseFiberPlan } from "../src/lib/fiber/parseFiber.js";

const text = [
  "Piano nutrizionale di", "Atleta Finto",
  "A A B A A B B", "lunedì martedì mercoledì giovedì venerdì sabato domenica",
  "Carb Prot Grassi Calorie", "A Giorni di prova", "100 50 20 800",
  "Pranzo 100 50 20 800", "Riso bianco 100g",
  "Note",
  "Idratazione. 3-4L/die.",
  "INTEGRAZIONE", "TUTTI I GIORNI", "DOPO CENA",
  "Formulazione per stress: Prodotto Calma – Marca Finta - 1 capsula [solo in periodi",
  "lavorativamente stressanti]",
  "Magnesio: Magnesio Prova – Marca Finta - 1 capsula",
  "GIORNI ALTERNI o 4 GIORNI FISSI (lunedì, mercoledì, venerdì, domenica)",
  "DOPO PRANZO",
  "Vitamina K2: Vitamina D3 + K2 – Marca Finta - 1 capsula",
].join("\n");

const plan = parseFiberPlan({ pages: [{ page: 1, lines: text.split("\n") }] });
const byName = n => plan.supplements.find(s => s.name === n);

describe("integratori a giorni alterni o fissi", () => {
  it("l'intestazione con i giorni fissi vale come giorni alterni", () => {
    expect(byName("Vitamina K2")).toMatchObject({ schedule: "alternate", moment: "Dopo pranzo" });
    expect(byName("Magnesio").schedule).toBe("daily");
  });
  it("la scelta dei giorni fissi resta nelle note", () => {
    expect(plan.notes).toContain("Integratori a giorni alterni o 4 giorni fissi (lunedì, mercoledì, venerdì, domenica).");
  });
  it("la parentesi quadra che va a capo resta intera", () => {
    expect(byName("Formulazione per stress")).toMatchObject({ dose: { qty: 1, unit: "capsula" },
      instructions: "[solo in periodi lavorativamente stressanti]" });
    expect(plan.notes.join(" ")).not.toMatch(/lavorativamente/);
    expect(byName("Formulazione per stress").continues).toBeUndefined();
  });
});

describe("note che vanno a capo senza virgola", () => {
  const p = parseFiberPlan({ pages: [{ page: 1, lines: [
    "Piano nutrizionale di", "Atleta Finto", "A A A A A A A", "lunedì martedì mercoledì giovedì venerdì sabato domenica",
    "Carb Prot Grassi Calorie", "A Giorni di prova", "100 50 20 800", "Pranzo 100 50 20 800", "Riso bianco 100g",
    "Note", "Caffè. Massimo 5, di cui uno pre-workout; tenere", "la polvere solo nei giorni LOWER.",
    "Bevande alcoliche. Zero.", "Ristorazione. Una pizza a settimana, al momento puoi", "sostituirla a una cena di riposo.",
  ] }] });
  it("la riga in minuscolo continua la nota di sopra", () => {
    expect(p.notes).toEqual([
      "Caffè. Massimo 5, di cui uno pre-workout; tenere la polvere solo nei giorni LOWER.",
      "Bevande alcoliche. Zero.",
      "Ristorazione. Una pizza a settimana, al momento puoi sostituirla a una cena di riposo.",
    ]);
  });
});
