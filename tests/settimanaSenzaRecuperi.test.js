// Nave 14/12 (Toty): "sabato non ho fatto Lower e l'app mi ha traslato tutta la settimana". Un allenamento non fatto
// non si recupera per forza, e chi comincia a metà settimana parte dal giorno giusto. Dati finti.
import { describe, expect, it } from "vitest";
import { planForDay, upcomingDays } from "../src/lib/trainingRotation.js";
import { skipRows, skippedLog } from "../src/lib/dayMove.js";

const ss = [{ id: "push", name: "Push", position: 0 }, { id: "pull1", name: "Pull 1", position: 1 }, { id: "pull2", name: "Pull 2", position: 2 }, { id: "lower", name: "Lower", position: 3 }];
const prog = { id: "t", training_weekdays: [1, 2, 4, 5, 6], rotation: ["push", "pull1", "push", "pull2", "lower"] };
const done = (day, id) => ({ program_id: "t", session_id: id, session_name: id, performed_on: day, status: "done", finished_at: `${day}T19:00` });
const wk = (from, logs = [], overrides = [], program = prog, sessions = ss) => upcomingDays({ from, days: 7, program, sessions, logs, overrides })
  .map(d => `${d.day.slice(8)}:${d.kind === "training" ? d.session.id : d.kind}`);

describe("settimana fissa: gli allenamenti non fatti non si recuperano per forza", () => {
  it("Toty: comincia venerdì con Pull 2, sabato non fa Lower, lunedì è Push", () => {
    const logs = [done("2026-12-11", "pull2")];
    expect(wk("2026-12-14", logs)).toEqual(["14:push", "15:pull1", "16:rest", "17:push", "18:pull2", "19:lower", "20:rest"]);
    expect(planForDay({ day: "2026-12-14", program: prog, sessions: ss, logs, overrides: [] }).session.id).toBe("push");
  });

  it("una settimana intera senza allenarsi: si riparte dal giorno della settimana", () => {
    expect(wk("2026-12-24", [done("2026-12-11", "pull2")])[0]).toBe("24:push");
    expect(wk("2026-12-23", [done("2026-12-11", "pull2")])).toEqual(["23:rest", "24:push", "25:pull2", "26:lower", "27:rest", "28:push", "29:pull1"]);
  });

  it("recupera da sé: Lower fatta la domenica, lunedì è Push", () => {
    expect(wk("2026-12-14", [done("2026-12-11", "pull2"), done("2026-12-13", "lower")])[0]).toBe("14:push");
  });

  it("la Push del giovedì si riconosce dal giorno: dopo viene Pull 2", () => {
    expect(wk("2026-12-11", [done("2026-12-10", "push")])[0]).toBe("11:pull2");
    expect(wk("2026-12-08", [done("2026-12-07", "push")])[0]).toBe("08:pull1");
  });

  it("comincia di mercoledì senza niente nel registro: giovedì è la Push del giovedì", () => {
    expect(wk("2026-12-16")).toEqual(["16:rest", "17:push", "18:pull2", "19:lower", "20:rest", "21:push", "22:pull1"]);
  });
});

describe("Saltata: non la recupero, la recupero, slitta tutto", () => {
  const logs = [done("2026-12-11", "pull2")];
  const skip = (mode, day = "2026-12-15") => {
    const rows = skipRows({ athleteId: "a", day, mode, weekdays: prog.training_weekdays, overrides: [] });
    const log = skippedLog({ id: "s", athleteId: "a", programId: "t", day, session: ss[1], note: "febbre", now: "t" });
    return wk("2026-12-14", [...logs, log], rows);
  };
  it("non la recupero: martedì riposo, il resto della settimana resta com'è", () => {
    expect(skipRows({ athleteId: "a", day: "2026-12-15", mode: "drop", weekdays: [], overrides: [] })[0]).toMatchObject({ kind: "rest", source: "skip" });
    expect(skip("drop")).toEqual(["14:push", "15:skipped", "16:rest", "17:push", "18:pull2", "19:lower", "20:rest"]);
  });
  it("la recupero: Pull 1 passa a giovedì e le sedute scalano", () => {
    expect(skip("slide")).toEqual(["14:push", "15:skipped", "16:rest", "17:pull1", "18:push", "19:pull2", "20:rest"]);
  });
  it("non la recupero anche giorni dopo: resta persa", () => {
    const rows = skipRows({ athleteId: "a", day: "2026-12-15", mode: "drop", weekdays: [], overrides: [] });
    const log = skippedLog({ id: "s", athleteId: "a", programId: "t", day: "2026-12-15", session: ss[1], note: "x", now: "t" });
    expect(wk("2026-12-17", [...logs, done("2026-12-14", "push"), log], rows)[0]).toBe("17:push");
  });
});

describe("rotazione libera (più sedute che giorni)", () => {
  const program = { id: "t", training_weekdays: [1, 3, 5] };
  const sessions = ["A", "B", "C", "D"].map((name, position) => ({ id: name, name, position }));
  it("un giorno non fatto si perde anche qui: dopo A di lunedì e mercoledì vuoto, venerdì è C", () => {
    expect(wk("2026-12-04", [done("2026-11-30", "A")], [], program, sessions)[0]).toBe("04:C");
  });
});
