import { describe, expect, it } from "vitest";
import { shiftRows, dayTypeRow, undoShift } from "../src/lib/dayShift.js";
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

describe("annulla oggi riposo: torna il giorno scelto prima (revisione 6/12)", () => {
  // Oggi lunedì scelto a mano B (diverso dallo standard A), sabato scelto a mano A.
  const manual = [
    { day: "2026-12-07", kind: "rest", day_type: "B", like_day: null, source: "manual" },
    { day: "2026-12-12", kind: "training", day_type: "A", like_day: null, source: "manual" },
  ];
  const rows = shiftRows({ athleteId: "x", today: "2026-12-07", weekdays, overrides: manual });
  it("lo spostamento ricorda la scelta di ogni giorno toccato, anche sabato e la domenica dopo", () => {
    expect(rows[0].prev).toMatchObject({ day_type: "B", source: "manual" });
    expect(rows[5].prev).toMatchObject({ day_type: "A", source: "manual" });
    expect(rows[1].prev).toBeNull();
    expect(rows[6]).toMatchObject({ day: "2026-12-13", day_type: "A", like_day: null }); // domenica fa il sabato scelto a mano
  });
  it("annullando, lunedì torna B e sabato A; gli altri giorni tornano standard", () => {
    const { restore, remove } = undoShift(rows);
    const after = restore.map(({ day, kind, day_type, like_day, source }) => ({ day, kind, day_type, like_day, source }));
    expect(after).toEqual(manual);
    expect(remove).toEqual(["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-13", "2026-12-14"]);
    expect(dayTypeFor(content, "2026-12-07", after).key).toBe("B");
  });
  it("un secondo riposo sopra il primo conserva la scelta originale", () => {
    const again = shiftRows({ athleteId: "x", today: "2026-12-07", weekdays, overrides: rows });
    expect(again[0].prev).toMatchObject({ day_type: "B" });
  });
});
