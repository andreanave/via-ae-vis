// Scheda con una seduta che si ripete nella settimana (Push lunedì e giovedì): dati finti.
import { describe, expect, it } from "vitest";
import { nextSession, rotationSlots, upcomingDays } from "../src/lib/trainingRotation.js";

const sessions = [
  { id: "push", position: 0, name: "Push" },
  { id: "pull1", position: 1, name: "Pull 1" },
  { id: "pull2", position: 2, name: "Pull 2" },
  { id: "lower", position: 3, name: "Lower" },
];
const program = { id: "p", training_weekdays: [1, 2, 4, 5, 6], rotation: ["push", "pull1", "push", "pull2", "lower"] };
const done = (day, session_id) => ({ program_id: "p", performed_on: day, status: "done", session_id, finished_at: `${day}T19:00` });

describe("rotazione con una seduta ripetuta", () => {
  it("l'ordine segue la rotazione, la seduta resta una", () => {
    expect(rotationSlots(sessions, program).map(s => s.name)).toEqual(["Push", "Pull 1", "Push", "Pull 2", "Lower"]);
    expect(rotationSlots(sessions, { ...program, rotation: null }).map(s => s.id)).toEqual(["push", "pull1", "pull2", "lower"]);
  });
  it("dopo la Push del lunedì viene Pull 1, dopo quella del giovedì Pull 2", () => {
    expect(nextSession(sessions, [done("2027-03-01", "push")], program).name).toBe("Pull 1");
    expect(nextSession(sessions, [done("2027-03-01", "push"), done("2027-03-02", "pull1"), done("2027-03-04", "push")], program).name).toBe("Pull 2");
    expect(nextSession(sessions, [done("2027-03-04", "push"), done("2027-03-05", "pull2"), done("2027-03-06", "lower")], program).name).toBe("Push");
  });
  it("vale anche col solo id della scheda (chiamate vecchie)", () => {
    expect(nextSession(sessions, [done("2027-03-01", "pull1")], "p").name).toBe("Pull 2");
  });
  it("calendario della settimana: lun Push, mar Pull 1, gio Push, ven Pull 2, sab Lower", () => {
    const days = upcomingDays({ from: "2027-03-01", days: 7, program, sessions, logs: [], overrides: [] });
    expect(days.filter(d => d.kind === "training").map(d => d.session.name)).toEqual(["Push", "Pull 1", "Push", "Pull 2", "Lower"]);
  });
});
