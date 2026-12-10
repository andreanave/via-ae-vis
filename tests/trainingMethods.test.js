import { describe, expect, it } from "vitest";
import { METHODS, blockMethod, methodById, methodsIn } from "../src/lib/trainingMethods.js";
import { APPROACHES } from "../src/lib/programEdit.js";

describe("metodiche di allenamento", () => {
  it("riconosce gli approcci scritti nella scheda di Nave Test", () => {
    expect(methodsIn("Carico fisso")).toEqual(["carico-fisso"]);
    expect(methodsIn("Carico fisso + drop meccanico")).toEqual(["carico-fisso", "drop-meccanico"]);
    expect(methodsIn("Carico fisso + back-off")).toEqual(["carico-fisso", "back-off-carico"]);
    expect(methodsIn("Target set @ 12RM")).toEqual(["serie-target"]);
    expect(methodsIn("Target set · corpo libero")).toEqual(["serie-target"]);
    expect(methodsIn("3 @ 15 RM")).toEqual(["serie-target"]);
  });

  it("distingue i nomi simili e le sigle del documento", () => {
    expect(methodsIn("Back-off intensità")).toEqual(["back-off-intensita"]);
    expect(methodsIn("Back off intensita")).toEqual(["back-off-intensita"]);
    expect(methodsIn("Carico fisso + Weight-drop: 2 x 7-10 + WD20%")).toEqual(["carico-fisso", "weight-drop"]);
    expect(methodsIn("2 x 7-10 + WD20%")).toEqual(["weight-drop"]);
    expect(methodsIn("3 x 7-10 + 2-P@50%")).toEqual(["parziali"]);
    expect(methodsIn("2 x 7-10 + 2-ISO-L@10s")).toEqual(["isometrica"]);
    expect(methodsIn("Drop meccanico")).toEqual(["drop-meccanico"]);
    expect(methodsIn("Piramidale")).toEqual([]);
    expect(methodsIn("")).toEqual([]);
    expect(methodsIn("Fai attenzione alla discesa")).toEqual([]);
  });

  it("ogni chip del coach del documento ha la sua spiegazione", () => {
    const fromDoc = APPROACHES.slice(0, 12);
    for (const a of fromDoc) expect(methodsIn(a), a).toHaveLength(1);
    for (const m of METHODS) expect(m.text.length, m.id).toBeGreaterThan(40);
    expect(methodById("nessuna")).toBeNull();
  });

  it("legge il tipo del blocco A1/A2 dall'approccio o dalle note", () => {
    expect(blockMethod([{ load: "Carico fisso + drop meccanico" }, { load: "Carico fisso + drop meccanico" }])).toBe("drop-meccanico");
    expect(blockMethod([{ load: "Carico fisso", notes: "Jump set con il crunch al cavo." }, { load: "Carico fisso" }])).toBe("jump-set");
    expect(blockMethod([{ load: "Superserie" }, {}])).toBe("superserie");
    expect(blockMethod([{}, {}])).toBe("jump-set");
  });
});
