import { describe, expect, it } from "vitest";
import { distinctFoods, weeklyMenu } from "../src/lib/kitchen/weeklyMenu.js";

const opt = (key, ...names) => ({ key, components: names.map(n => ({ name: n, qty: 100, unit: "g" })) });
const content = {
  weekPattern: ["A", "A", "A", "A", "A", "A", "A"],
  dayTypes: [{ key: "A", meals: [
    { key: "pranzo", name: "Pranzo", groups: [{ key: "p.1", options: [opt("p.1.1", "Riso basmati"), opt("p.1.2", "Pasta di semola")] },
      { key: "p.2", options: [opt("p.2.1", "Petto di pollo"), opt("p.2.2", "Merluzzo")] }] },
    { key: "cena", name: "Cena", groups: [{ key: "c.1", options: [opt("c.1.1", "Patate"), opt("c.1.2", "Riso basmati")] },
      { key: "c.2", options: [opt("c.2.1", "Salmone"), opt("c.2.2", "Petto di pollo")] }] },
  ] }],
};

describe("menu settimanale", () => {
  it("sceglie le opzioni che ripetono gli stessi alimenti", () => {
    const m = weeklyMenu(content, { start: "2026-12-07" });
    expect(distinctFoods(content, m, { start: "2026-12-07" })).toBe(2);
    expect(new Set([...m.values()].map(k => k.slice(0, 1)))).toBeTruthy();
  });

  it("rispetta le scelte fatte a mano e gli alimenti da evitare", () => {
    const m = weeklyMenu(content, { start: "2026-12-07", picks: new Map([["p.2", "p.2.2"]]), avoid: n => /riso/i.test(n) });
    expect(m.get("p.2")).toBe("p.2.2");
    expect(m.get("p.1")).toBe("p.1.2");
    expect(m.get("c.1")).toBe("c.1.1");
  });
});
