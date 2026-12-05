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
