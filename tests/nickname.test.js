// Soprannome e titoli: come l'app chiama le persone.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { callName, initials, nameWithNickname } from "../src/lib/format.js";

describe("nome con cui salutare", () => {
  it("usa il soprannome se c'è, altrimenti il primo nome senza titolo", () => {
    expect(callName("Andrea Navetta", "Nave")).toBe("Nave");
    expect(callName("Andrea Navetta", "  ")).toBe("Andrea");
    expect(callName("Dott. Ruggero Fattore", null)).toBe("Ruggero");
    expect(callName("Dott.ssa Anna Bianchi")).toBe("Anna");
    expect(callName("", "")).toBe("");
  });
  it("le iniziali saltano il titolo", () => {
    expect(initials("Dott. Ruggero Fattore")).toBe("RF");
    expect(initials("Andrea Navetta")).toBe("AN");
  });
  it("negli elenchi del coach il soprannome sta accanto al nome", () => {
    expect(nameWithNickname("Daniele Franco", "Pino")).toBe("Daniele Franco «Pino»");
    expect(nameWithNickname("Luca Ferri", null)).toBe("Luca Ferri");
  });
});

describe("saluti senza titolo (24/12)", () => {
  it("nessuna schermata taglia il nome al primo spazio: «Dott. Stefano» si chiama Stefano", () => {
    for (const f of ["src/features/guide/WelcomeGuide.jsx", "src/features/claim/ClaimPage.jsx", "src/features/master/PersonDetail.jsx", "src/ui/ProfileMenu.jsx"]) {
      const code = readFileSync(f, "utf8");
      expect(code, f).toContain("callName(");
      expect(code, f).not.toMatch(/(fullName|full_name)[^\n]{0,12}\.split\(" "\)\[0\]/);
    }
  });
});
