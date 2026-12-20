import { describe, expect, it } from "vitest";
import { limbAdvice, limbCheck, repsText } from "../src/lib/unilateral.js";

describe("esercizi unilaterali", () => {
  it("forte oltre il debole → pareggia, forte sotto → recupera di più", () => {
    expect(limbCheck(8, 10)).toBe("match");
    expect(limbCheck(8, 6)).toBe("rest");
    expect(limbCheck(8, 8)).toBeNull();
    expect(limbCheck(8, null)).toBeNull();
    expect(limbAdvice("match", 8)).toMatch(/fermati a 8/);
    expect(limbAdvice("rest", 8)).toMatch(/recupera di più/);
  });
  it("le ripetizioni si leggono debole/forte solo quando sono diverse", () => {
    expect(repsText({ reps: 9, reps_strong: 9 })).toBe("9");
    expect(repsText({ reps: 9, reps_strong: 11 })).toBe("9/11");
    expect(repsText({ reps: 9 })).toBe("9");
  });
});
