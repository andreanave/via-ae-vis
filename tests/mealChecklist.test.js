import { describe, expect, it } from "vitest";
import { freeTextGroup, groupTitle, textOf } from "../src/lib/mealChecklist.js";

const g = (...opts) => ({ key: "p.1", options: opts.map((n, i) => ({ key: `p.1.${i}`, components: n.split("+").map(x => ({ name: x.trim() })) })) });

describe("pasto da spuntare", () => {
  it("frutta e verdura a porzione si scrivono", () => {
    expect(freeTextGroup(g("Frutta fresca"))).toBe(true);
    expect(freeTextGroup(g("Verdura"))).toBe(true);
    expect(freeTextGroup(g("Riso basmati", "Pasta"))).toBe(false);
    expect(freeTextGroup(g("Yogurt + Frutta fresca"))).toBe(false);
  });
  it("titolo del gruppo dal tipo di alimento", () => {
    expect(groupTitle(g("Riso basmati", "Pasta di semola", "Gnocchi", "Cous cous"))).toBe("Carboidrati");
    expect(groupTitle(g("Petto di pollo", "Tacchino", "Merluzzo"))).toBe("Proteine");
    expect(groupTitle(g("Frutta fresca"))).toBe("Frutta");
    expect(groupTitle(g("Olio di oliva extra-vergine"))).toBe("Grassi");
  });
  it("testo scritto", () => {
    expect(textOf({ text: "una mela" })).toBe("una mela");
    expect(textOf("p.1.1")).toBe("");
  });
});
