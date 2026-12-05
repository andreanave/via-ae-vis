import { describe, expect, it } from "vitest";
import { resolveTheme, THEME_OPTIONS } from "../src/ui/theme.js";

describe("tema scelto dall'utente", () => {
  it("chiaro e scuro valgono a prescindere dal telefono", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
  it("automatico segue il telefono", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });
  it("offre le tre scelte", () => {
    expect(THEME_OPTIONS.map(o => o.value)).toEqual(["system", "light", "dark"]);
  });
});

// Revisione 5/12 sera: testo sul colore dello studio scelto per contrasto effettivo.
describe("testo sul colore dello studio", async () => {
  const { contrastRatio, onAccentFor } = await import("../src/ui/theme.js");
  it("sceglie sempre il colore con il contrasto più alto", () => {
    for (const c of ["#1c3d32", "#a9c7b6", "#7a6a2f", "#2f6fd6", "#e0b400", "#8a8a8a"]) {
      const on = onAccentFor(c);
      const other = on === "#141413" ? "#f8f7f4" : "#141413";
      expect(contrastRatio(c, on)).toBeGreaterThanOrEqual(contrastRatio(c, other));
    }
    expect(onAccentFor("#1c3d32")).toBe("#f8f7f4");
    expect(onAccentFor("#a9c7b6")).toBe("#141413");
  });
});
