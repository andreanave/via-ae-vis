import { describe, expect, it } from "vitest";
import { exerciseSummary, groupCatalog, moveItem, restLabel, supersetLinks, toggleSuperset } from "../src/lib/programEdit.js";

describe("creatore di schede", () => {
  it("riassume un esercizio in una riga", () => {
    expect(exerciseSummary({ sets: 3, reps: "6-8", load: "Carico fisso", rir: "2", tempo: "3-1-1", rest_seconds: 150 }))
      .toBe("Carico fisso · 3 × 6-8 · RIR 2 · TUT 3-1-1 · REC 2 min 30 s");
    expect(exerciseSummary({ sets: "", reps: "", rest_seconds: null })).toBe("1 × —");
    expect(restLabel(45)).toBe("45 s");
    expect(restLabel(120)).toBe("2 min");
    expect(restLabel(90)).toBe("1 min 30 s");
  });

  it("sposta un elemento", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b"], 1, 5)).toEqual(["a", "b"]);
  });

  it("unisce e separa i superset rinominando i gruppi", () => {
    let ex = [{ group_label: "" }, { group_label: "" }, { group_label: "" }, { group_label: "" }];
    ex = toggleSuperset(ex, 1);
    expect(ex.map(e => e.group_label)).toEqual(["A1", "A2", "", ""]);
    ex = toggleSuperset(ex, 3);
    expect(ex.map(e => e.group_label)).toEqual(["A1", "A2", "B1", "B2"]);
    ex = toggleSuperset(ex, 2);
    expect(ex.map(e => e.group_label)).toEqual(["A1", "A2", "A3", "A4"]);
    ex = toggleSuperset(ex, 1);
    expect(ex.map(e => e.group_label)).toEqual(["", "A1", "A2", "A3"]);
    expect(supersetLinks(ex)).toEqual([false, false, true, true]);
  });

  it("raggruppa il catalogo per gruppo muscolare", () => {
    const g = groupCatalog([{ name: "Plank" }, { name: "Panca", muscle_group: "Pettorali" }, { name: "Squat", muscle_group: "Quadricipiti" }]);
    expect(g.map(([k]) => k)).toEqual(["Pettorali", "Quadricipiti", "Senza gruppo"]);
  });
});

// Revisione 5/12 sera: spostare non deve cambiare la composizione di un superset.
describe("riordino che rispetta i superset", async () => {
  const { moveExercise } = await import("../src/lib/programEdit.js");
  const make = () => [
    { id: "a", name: "A", group_label: "A1" },
    { id: "b", name: "B", group_label: "A2" },
    { id: "c", name: "C", group_label: "" },
  ];
  const view = list => list.map(e => `${e.id}${e.group_label}`).join(" ");

  it("un esercizio da solo scavalca il superset invece di entrarci", () => {
    expect(view(moveExercise(make(), 2, 1))).toBe("c aA1 bA2");
  });
  it("dentro il superset scambia i membri e il gruppo resta lo stesso", () => {
    expect(view(moveExercise(make(), 1, 0))).toBe("bA1 aA2 c");
  });
  it("un membro spostato fuori porta con sé tutto il superset", () => {
    expect(view(moveExercise(make(), 1, 2))).toBe("c aA1 bA2");
    expect(view(moveExercise(moveExercise(make(), 2, 0), 0, 1))).toBe("aA1 bA2 c");
  });
  it("con due superset vicini ognuno resta intero", () => {
    const list = [...make().slice(0, 2), { id: "d", name: "D", group_label: "B1" }, { id: "e", name: "E", group_label: "B2" }];
    expect(view(moveExercise(list, 2, 1))).toBe("dA1 eA2 aB1 bB2");
  });
});
