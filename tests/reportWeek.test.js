import { describe, expect, it } from "vitest";
import { averageText, dailyKeys, weekTable } from "../src/lib/reportWeek.js";
import { formatNumber } from "../src/lib/checkinMath.js";

const config = { morning: ["weight", "sleep_quality"], evening: ["stress", "sleep_quality"], weekly: [], weekday: 0 };
const entry = (day, moment, values) => ({ day, moment, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { v }])) });

describe("settimana del Report", () => {
  it("domande senza doppioni", () => {
    expect(dailyKeys(config)).toEqual(["weight", "sleep_quality", "stress"]);
  });

  it("due pesate da 70 e 72 e cinque giorni vuoti: media 71 kg con 2 pesate", () => {
    const entries = [entry("2026-11-30", "morning", { weight: 70 }), entry("2026-12-03", "morning", { weight: 72 })];
    const { days, rows } = weekTable(config, entries, "2026-12-06");
    expect(days).toHaveLength(7);
    const w = rows.find(r => r.key === "weight");
    expect(w.values.filter(v => v !== null)).toEqual([70, 72]);
    expect(averageText(w, formatNumber)).toBe("71 kg di media · 2 pesate");
  });

  it("una pesata sola e nessuna pesata", () => {
    const one = weekTable(config, [entry("2026-12-01", "morning", { weight: 71 })], "2026-12-06").rows[0];
    expect(averageText(one, formatNumber)).toBe("71 kg di media · 1 pesata");
    const none = weekTable(config, [], "2026-12-06").rows[0];
    expect(averageText(none, formatNumber)).toBe("Nessuna pesata questa settimana");
  });

  it("scale: media sui giorni compilati", () => {
    const rows = weekTable(config, [entry("2026-12-01", "evening", { stress: 4 }), entry("2026-12-02", "evening", { stress: 7 })], "2026-12-06").rows;
    expect(averageText(rows.find(r => r.key === "stress"), formatNumber)).toBe("5,5 / 10 di media · 2 giorni");
  });
});
