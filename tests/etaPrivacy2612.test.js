import { describe, expect, it } from "vitest";
import { controllerIncomplete, minAge, privacyNotice } from "../src/lib/privacyNotice.js";

const age = solo => privacyNotice({ solo }).find(([t]) => t === "Età minima")[1];

describe("età minima (Nave 26/12)", () => {
  it("18 anni da soli, 16 con uno studio che risponde dei minorenni", () => {
    expect([minAge(true), minAge(false)]).toEqual([18, 16]);
    expect(age(true)).toBe("18 anni.");
    expect(age(false)).toMatch(/^16 anni\. .*lo studio/);
  });
  it("l'indirizzo serve allo studio, non a NaveLab", () => {
    const c = { name: "Nome", email: "a@b.it" };
    expect(controllerIncomplete(c)).toBe(true);
    expect(controllerIncomplete(c, true)).toBe(false);
  });
});
