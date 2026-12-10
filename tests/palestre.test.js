import { describe, expect, it } from "vitest";
import { availableOnly, countMarks, filterByGym, gymLabel, gymStatus, marksFrom, nextMark } from "../src/lib/gyms.js";

const list = [{ id: "hack", name: "Hack squat" }, { id: "pendulum", name: "Pendulum squat" }, { id: "panca", name: "Panca piana" }];
const marks = marksFrom([{ exercise_id: "hack", available: true }, { exercise_id: "pendulum", available: false }]);

describe("palestra dell'atleta", () => {
  it("dice se un esercizio c'è, non c'è o è da segnare", () => {
    expect(gymStatus(marks, "hack")).toBe("si");
    expect(gymStatus(marks, "pendulum")).toBe("no");
    expect(gymStatus(marks, "panca")).toBe("");
    expect(gymStatus(marks, null)).toBe("");
    expect(gymStatus(null, "hack")).toBe("");
  });

  it("nella scheda nasconde solo quelli che mancano", () => {
    expect(availableOnly(list, marks).map(e => e.id)).toEqual(["hack", "panca"]);
    expect(availableOnly(list, null)).toBe(list);
  });

  it("filtra e conta nel catalogo", () => {
    expect(filterByGym(list, marks, "si").map(e => e.id)).toEqual(["hack"]);
    expect(filterByGym(list, marks, "no").map(e => e.id)).toEqual(["pendulum"]);
    expect(filterByGym(list, marks, "da-segnare").map(e => e.id)).toEqual(["panca"]);
    expect(filterByGym(list, marks, "")).toBe(list);
    expect(countMarks(list, marks)).toEqual({ si: 1, no: 1, "da-segnare": 1 });
  });

  it("toccare di nuovo lo stesso segno lo toglie", () => {
    expect(nextMark("", "si")).toBe("si");
    expect(nextMark("si", "si")).toBe("");
    expect(nextMark("si", "no")).toBe("no");
  });

  it("nome con la città", () => {
    expect(gymLabel({ name: "RS Fitness Club", city: "Vercelli" })).toBe("RS Fitness Club · Vercelli");
    expect(gymLabel(null)).toBe("");
  });
});
