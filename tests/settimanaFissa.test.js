import { describe, expect, it } from "vitest";
import { isPinnedWeek, pinnedSession, planForDay, upcomingDays } from "../src/lib/trainingRotation.js";

// Toty (Nave 11/12): lun Push, mar Pull 1, gio Push, ven Pull 2, sab Lower, qualunque cosa sia stata fatta prima.
const sessions = [
  { id: "push", position: 0, name: "Push" }, { id: "pull1", position: 1, name: "Pull 1" },
  { id: "pull2", position: 2, name: "Pull 2" }, { id: "lower", position: 3, name: "Lower" },
];
const program = { id: "p", training_weekdays: [1, 2, 4, 5, 6], rotation: ["push", "pull1", "push", "pull2", "lower"] };
// 14/12/2026 è lunedì.
const week = { "2026-12-14": "Push", "2026-12-15": "Pull 1", "2026-12-17": "Push", "2026-12-18": "Pull 2", "2026-12-19": "Lower" };

describe("settimana fissa", () => {
  it("ogni giorno ha la sua seduta anche senza storico", () => {
    for (const [day, name] of Object.entries(week)) expect(pinnedSession(day, sessions, program)?.name).toBe(name);
    expect(pinnedSession("2026-12-16", sessions, program)).toBeNull();
  });
  it("venerdì propone Pull 2 anche se la prima seduta non è mai stata fatta", () => {
    const p = planForDay({ day: "2026-12-11", program, sessions, logs: [], overrides: [] });
    expect(p).toMatchObject({ kind: "training", session: { name: "Pull 2" } });
  });
  it("nel riposo indica la seduta del prossimo giorno di allenamento", () => {
    expect(planForDay({ day: "2026-12-16", program, sessions, logs: [], overrides: [] }).session.name).toBe("Push");
    expect(planForDay({ day: "2026-12-13", program, sessions, logs: [], overrides: [] }).session.name).toBe("Push");
  });
  it("il calendario segue i giorni, non la rotazione", () => {
    const logs = [{ performed_on: "2026-12-14", status: "done", session_id: "pull2", program_id: "p" }];
    const days = upcomingDays({ from: "2026-12-15", days: 5, program, sessions, logs, overrides: [] });
    expect(days.map(d => d.session?.name || d.kind)).toEqual(["Pull 1", "rest", "Push", "Pull 2", "Lower"]);
  });
  it("una rotazione più corta dei giorni resta a rotazione (Upper/Lower di Nave)", () => {
    expect(isPinnedWeek({ training_weekdays: [0, 1, 2, 3, 4, 5, 6], rotation: null })).toBe(false);
    expect(isPinnedWeek({ training_weekdays: [1, 3, 5], rotation: ["a", "b"] })).toBe(false);
  });
});
