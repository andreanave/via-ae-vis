import { describe, expect, it } from "vitest";
import { aggregateField, dailyValue, formatNumber, missingRequired } from "../src/lib/checkinMath.js";
import { FIELD_BY_KEY, bristolList, formatDuration } from "../src/lib/checkinFields.js";

const entry = (moment, values) => ({ [moment]: { values } });

describe("campi del Report (vocali 30/11 e 4/12)", () => {
  it("il sonno si legge in ore e minuti", () => {
    expect(formatDuration(7.5)).toBe("7 h 30 min");
    expect(formatDuration(8)).toBe("8 h");
    expect(formatDuration(6.999)).toBe("7 h");
    expect(formatNumber(7.25, FIELD_BY_KEY.sleep_hours)).toBe("7 h 15 min");
  });

  it("le scale vanno da 1 a 10", () => {
    for (const f of Object.values(FIELD_BY_KEY).filter(x => x.type === "scale")) expect([f.min, f.max]).toEqual([1, 10]);
    expect(FIELD_BY_KEY.food_focus && FIELD_BY_KEY.libido).toBeTruthy();
  });

  it("Bristol: una voce per evacuazione, 'nessuna' è diversa dal vuoto", () => {
    expect(bristolList([4, 6])).toEqual([4, 6]);
    expect(bristolList("none")).toEqual([]);
    expect(bristolList(3)).toEqual([3]);
    const byDay = {
      "2026-12-01": { ...entry("morning", { bristol: { v: [4] } }), ...entry("evening", { bristol: { v: [6] } }) },
      "2026-12-02": entry("morning", { bristol: { v: "none" } }),
      "2026-12-03": entry("morning", {}),
    };
    expect(dailyValue(byDay["2026-12-01"], "bristol").v).toEqual([4, 6]);
    expect(dailyValue(byDay["2026-12-02"], "bristol").v).toBe("none");
    expect(dailyValue(byDay["2026-12-03"], "bristol")).toBeNull();
    const agg = aggregateField("bristol", Object.keys(byDay), byDay);
    expect(agg).toMatchObject({ value: 5, count: 2 });
    expect(formatNumber("none", FIELD_BY_KEY.bristol)).toBe("Nessuna");
    expect(formatNumber([3, 4], FIELD_BY_KEY.bristol)).toBe("3 · 4");
  });

  it("il ciclo è una scelta e conta come risposta", () => {
    expect(formatNumber("start", FIELD_BY_KEY.cycle)).toBe("Inizio ciclo");
    expect(missingRequired([{ key: "cycle", required: true }], {}, { cycle: "during" })).toEqual([]);
    expect(missingRequired([{ key: "cycle", required: true }], {}, {})).toEqual(["cycle"]);
  });
});
