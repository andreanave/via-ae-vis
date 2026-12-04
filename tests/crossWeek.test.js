import { describe, expect, it } from "vitest";
import { crossWeeks, planAt, plannedWeek } from "../src/lib/crossWeek.js";

const content = {
  weekPattern: ["A", "A", "B", "A", "B", "A", "B"],
  dayTypes: [
    { key: "A", printed: { kcal: 2400, protein: 160, carbs: 280, fat: 70 } },
    { key: "B", printed: { kcal: 2000, protein: 160, carbs: 200, fat: 70 } },
  ],
};

describe("incrocio settimanale del coach", () => {
  it("calorie del piano: media dei 7 giorni secondo A/B", () => {
    // 4 giorni A e 3 giorni B → (4*2400 + 3*2000) / 7 = 2229
    expect(plannedWeek(content, "2026-12-06").kcal).toBe(2229);
    expect(plannedWeek(null, "2026-12-06")).toBeNull();
  });

  it("usa il piano valido in quella settimana", () => {
    const plans = [
      { id: "1", status: "archived", valid_from: "2026-10-01", content, version: 1 },
      { id: "2", status: "active", valid_from: "2026-11-20", content, version: 2 },
      { id: "3", status: "draft", valid_from: "2026-11-01", content, version: 3 },
    ];
    expect(planAt(plans, "2026-11-15").id).toBe("1");
    expect(planAt(plans, "2026-11-29").id).toBe("2");
    expect(planAt(plans, "2026-09-01")).toBeNull();
  });

  it("mette insieme report, peso, sonno, passi e sedute", () => {
    const entries = [
      { day: "2026-12-01", values: { weight: { v: 80 }, sleep_hours: { v: 7 }, steps: { v: 8000 } } },
      { day: "2026-12-03", values: { weight: { v: 79 } } },
    ];
    const rows = crossWeeks({ entries, workouts: [{ performed_on: "2026-12-02", status: "done" }],
      weeklies: [{ week_end: "2026-12-06", status: "confirmed", confirmed_at: "2026-12-06T20:00:00Z" }],
      plans: [{ status: "active", valid_from: "2026-11-01", content, title: "Piano", version: 2 }],
      today: "2026-12-04", weekday: 0, weeks: 2 });
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ weekEnd: "2026-12-06", weight: 79.5, sleep: 7, steps: 8000, workouts: 1, reportAt: "2026-12-06T20:00:00Z" });
    expect(rows[1].plan.kcal).toBe(2229);
  });
});
