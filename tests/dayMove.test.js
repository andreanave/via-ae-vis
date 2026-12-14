import { describe, expect, it } from "vitest";
import { moveRows, skipRows, skippedLog, trainHereRows, weekdaysLabel, withRows } from "../src/lib/dayMove.js";
import { upcomingDays } from "../src/lib/trainingRotation.js";

// Settimana come lo screenshot di Nave: venerdì 11/12 riposo, sab L2, dom off, lun U1, mar L1, mer off, gio U2.
const sessions = [
  { id: "u1", name: "Upper 1", position: 0 }, { id: "l1", name: "Lower 1", position: 1 },
  { id: "u2", name: "Upper 2", position: 2 }, { id: "l2", name: "Lower 2", position: 3 },
];
const program = { id: "p", training_weekdays: [1, 2, 4, 6] };
const logs = [{ program_id: "p", session_id: "u2", session_name: "Upper 2", performed_on: "2026-12-10", status: "done", finished_at: "x" }];
const week = (overrides, l = logs) => upcomingDays({ from: "2026-12-11", days: 7, program, sessions, logs: l, overrides })
  .map(d => `${d.day.slice(8)}:${d.kind === "training" ? d.session.id : d.kind}`);
const A = "a";

describe("spostare i giorni di allenamento", () => {
  it("la settimana di partenza", () => {
    expect(week([])).toEqual(["11:rest", "12:l2", "13:rest", "14:u1", "15:l1", "16:rest", "17:u2"]);
  });

  it("sposta sabato a domenica: la seduta resta Lower 2", () => {
    const rows = moveRows({ athleteId: A, from: "2026-12-12", to: "2026-12-13" });
    expect(rows.map(r => [r.day, r.kind, r.source])).toEqual([["2026-12-12", "rest", "manual"], ["2026-12-13", "training", "manual"]]);
    expect(week(rows)).toEqual(["11:rest", "12:rest", "13:l2", "14:u1", "15:l1", "16:rest", "17:u2"]);
  });

  it("allenarsi oggi al posto di sabato", () => {
    expect(week(trainHereRows({ athleteId: A, day: "2026-12-11", from: "2026-12-12" })))
      .toEqual(["11:l2", "12:rest", "13:rest", "14:u1", "15:l1", "16:rest", "17:u2"]);
  });

  it("seduta in più: le altre scalano", () => {
    expect(week(trainHereRows({ athleteId: A, day: "2026-12-13" }))).toEqual(["11:rest", "12:l2", "13:u1", "14:l1", "15:u2", "16:rest", "17:l2"]);
  });

  it("saltata, le sedute scalano sui giorni di allenamento", () => {
    const rows = skipRows({ athleteId: A, day: "2026-12-12", mode: "slide", weekdays: program.training_weekdays, overrides: [] });
    const log = skippedLog({ id: "s", athleteId: A, programId: "p", day: "2026-12-12", session: sessions[3], note: " palestra chiusa ", now: "t" });
    expect(log).toMatchObject({ status: "skipped", session_id: "l2", notes: "palestra chiusa", performed_on: "2026-12-12" });
    expect(week(rows, [...logs, log])).toEqual(["11:rest", "12:skipped", "13:rest", "14:l2", "15:u1", "16:rest", "17:l1"]);
  });

  it("saltata, tutta la settimana si sposta di un giorno", () => {
    const rows = skipRows({ athleteId: A, day: "2026-12-12", mode: "shift", weekdays: program.training_weekdays, overrides: [] });
    expect(rows[0]).toMatchObject({ day: "2026-12-12", kind: "rest", source: "shift" });
    expect(week(rows)).toEqual(["11:rest", "12:rest", "13:l2", "14:rest", "15:u1", "16:l1", "17:rest"]);
  });

  it("anteprima: le righe nuove sostituiscono quelle dello stesso giorno", () => {
    const old = [{ day: "2026-12-12", kind: "training" }, { day: "2026-12-20", kind: "rest" }];
    expect(withRows(old, [{ day: "2026-12-12", kind: "rest" }])).toEqual([{ day: "2026-12-20", kind: "rest" }, { day: "2026-12-12", kind: "rest" }]);
  });

  it("giorni in italiano, dal lunedì", () => {
    expect(weekdaysLabel([6, 1, 0, 3])).toBe("lun, mer, sab, dom");
  });
});

describe("rotazione che parte dal giorno della settimana (Toty 11/12)", () => {
  const ss = [{ id: "push", name: "Push", position: 0 }, { id: "pull1", name: "Pull 1", position: 1 }, { id: "pull2", name: "Pull 2", position: 2 }, { id: "lower", name: "Lower", position: 3 }];
  const prog = { id: "t", training_weekdays: [1, 2, 4, 5, 6], rotation: ["push", "pull1", "push", "pull2", "lower"] };
  const wk = (from, l = []) => upcomingDays({ from, days: 7, program: prog, sessions: ss, logs: l, overrides: [] })
    .map(d => `${d.day.slice(8)}:${d.kind === "training" ? d.session.id : d.kind}`);
  it("senza sedute fatte, venerdì è Pull 2 e lunedì Push", () => {
    expect(wk("2026-12-11")).toEqual(["11:pull2", "12:lower", "13:rest", "14:push", "15:pull1", "16:rest", "17:push"]);
  });
  it("partendo di domenica, si comincia dal lunedì", () => {
    expect(wk("2026-12-13")).toEqual(["13:rest", "14:push", "15:pull1", "16:rest", "17:push", "18:pull2", "19:lower"]);
  });
  it("con sedute fatte decide lo storico", () => {
    const l = [{ program_id: "t", session_id: "push", session_name: "Push", performed_on: "2026-12-10", status: "done", finished_at: "x" }];
    // Push fatta di giovedì = la Push del giovedì: dopo viene Pull 2 (14/12, prima l'app ripartiva da Pull 1).
    expect(wk("2026-12-11", l)[0]).toBe("11:pull2");
  });
});
