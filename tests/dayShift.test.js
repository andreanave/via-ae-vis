import { describe, expect, it } from "vitest";
import { shiftRows, dayTypeRow } from "../src/lib/dayShift.js";
import { dayTypeFor } from "../src/lib/fiber/planDay.js";

// Settimana: lun A, mar A, mer B, gio A, ven A, sab B, dom B. Allenamento lun, mar, gio, ven.
const content = {
  weekPattern: ["A", "A", "B", "A", "A", "B", "B"],
  dayTypes: [{ key: "A", label: "Allenamento", training: true, meals: [] }, { key: "B", label: "Riposo", training: false, meals: [] }],
};
const weekdays = [1, 2, 4, 5];

describe("oggi riposo: la settimana scala di un giorno", () => {
  // 2026-12-07 è lunedì.
  const rows = shiftRows({ athleteId: "x", today: "2026-12-07", weekdays, overrides: [] });
  it("oggi off, domani fa lunedì, mercoledì fa martedì, giovedì fa mercoledì (riposo)", () => {
    expect(rows).toHaveLength(8);
    expect(rows[0]).toMatchObject({ day: "2026-12-07", kind: "rest" });
    expect(rows[1]).toMatchObject({ day: "2026-12-08", kind: "training", like_day: "2026-12-07" });
    expect(rows[3]).toMatchObject({ day: "2026-12-10", kind: "rest", like_day: "2026-12-09" });
  });
  it("l'alimentazione segue: oggi giorno di riposo, giovedì tipo B come il mercoledì", () => {
    expect(dayTypeFor(content, "2026-12-07", rows).key).toBe("B");
    expect(dayTypeFor(content, "2026-12-08", rows).key).toBe("A");
    expect(dayTypeFor(content, "2026-12-10", rows).key).toBe("B");
    expect(dayTypeFor(content, "2026-12-16", rows).key).toBe("B"); // dopo la settimana torna normale (mercoledì)
  });
  it("tipo scelto a mano per oggi", () => {
    const row = dayTypeRow({ athleteId: "x", day: "2026-12-09", dayType: content.dayTypes[0] });
    expect(row).toMatchObject({ kind: "training", day_type: "A", source: "manual" });
    expect(dayTypeFor(content, new Date("2026-12-09T09:00:00"), [row]).key).toBe("A");
  });
});
