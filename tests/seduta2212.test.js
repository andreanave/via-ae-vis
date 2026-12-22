// Nave 22/12: allenamenti registrati dopo, note per due allenamenti, avviso su cosa manca a fine seduta.
import { describe, expect, it, vi } from "vitest";
import { closingTime, isLate, keepSets, lateDoneAt, missedYesterday, missingItems, moveWorkout, pastDays, shiftDays } from "../src/lib/lateWorkout.js";
import { previousNote } from "../src/lib/trainingRotation.js";
import { restShort } from "../src/lib/programEdit.js";
import { createOutbox } from "../src/lib/trainingOutbox.js";
import { read as readNotes, write as writeNotes } from "../src/features/training/usePinnedNotes.js";
import { inOrder } from "../src/lib/inOrder.js";

const sessions = ["Upper 1", "Lower 1", "Upper 2", "Lower 2"].map((name, position) => ({ id: `s${position + 1}`, name, position }));
const program = { id: "p", starts_on: "2026-12-07", training_weekdays: [1, 2, 4, 6] };
const log = (id, performed_on, session, status = "done") => ({ id, program_id: "p", performed_on, status, session_id: `s${session}`, session_name: sessions[session - 1].name, finished_at: `${performed_on}T19:00:00Z` });
const week = [log("a", "2026-12-14", 1), log("b", "2026-12-15", 2), log("c", "2026-12-17", 3), log("d", "2026-12-19", 4)];

describe("allenamento fatto e non segnato", () => {
  it("lunedì 21 mancante: martedì si propone Upper 1, anche se oggi si è già fatta un'altra seduta", () => {
    const args = { today: "2026-12-22", program, sessions };
    expect(missedYesterday({ ...args, logs: week })).toMatchObject({ day: "2026-12-21", session: { name: "Upper 1" } });
    expect(missedYesterday({ ...args, logs: [...week, log("e", "2026-12-22", 2)] })?.session.name).toBe("Upper 1");
  });
  it("niente avviso se ieri era riposo, è già nel registro (anche saltata o aperta) o la scheda parte oggi", () => {
    expect(missedYesterday({ today: "2026-12-21", program, sessions, logs: week })).toBeNull();
    for (const st of ["done", "skipped", "in_progress"]) expect(missedYesterday({ today: "2026-12-22", program, sessions, logs: [...week, log("e", "2026-12-21", 1, st)] })).toBeNull();
    expect(missedYesterday({ today: "2026-12-22", program: { ...program, starts_on: "2026-12-22" }, sessions, logs: [] })).toBeNull();
    expect(missedYesterday({ today: "2026-12-22", program: null, sessions: [], logs: [] })).toBeNull();
  });
  it("la settimana passata mostra cosa risulta e cosa manca", () => {
    const d = pastDays({ today: "2026-12-22", program, sessions, logs: week });
    expect(d.map(x => x.kind)).toEqual(["rest", "done", "rest", "done", "rest", "training", "training"]);
    expect(d[1].session.name).toBe("Upper 2");
  });
  it("spostare la seduta conserva orari locali e serie, anche al cambio d'ora", () => {
    const m = moveWorkout({ performed_on: "2026-12-22", started_at: "2026-12-22T17:59:00.000Z", finished_at: null }, [{ id: "x", done_at: "2026-12-22T18:05:00.000Z", load: 40 }, { id: "y", done_at: null }, { id: "z", deleted: true }], "2026-12-21");
    expect(m.workout).toEqual({ performed_on: "2026-12-21", started_at: "2026-12-21T17:59:00.000Z", finished_at: null });
    expect(m.sets).toEqual([{ id: "x", done_at: "2026-12-21T18:05:00.000Z", load: 40 }, { id: "y", done_at: null }]);
    expect(new Date(shiftDays(new Date(2026, 9, 26, 18, 0).toISOString(), -2)).getHours()).toBe(18);
  });
  it("a posteriori: serie nel giorno della seduta; a cavallo della mezzanotte è ancora dal vivo", () => {
    const w = { status: "in_progress", performed_on: "2026-12-21", started_at: "2026-12-21T17:59:00.000Z", finished_at: "2026-12-21T19:14:00.000Z", exercise_notes: { _late: true } };
    expect(isLate(w, "2026-12-21")).toBe(true);
    expect(isLate({ ...w, status: "done" }, "2026-12-22")).toBe(false);
    expect(lateDoneAt(w, [])).toBe("2026-12-21T17:59:01.000Z");
    expect(lateDoneAt(w, [{ done_at: "2026-12-21T18:10:00.000Z" }])).toBe("2026-12-21T18:10:01.000Z");
    const night = { status: "in_progress", performed_on: "2026-12-21", started_at: "2026-12-21T22:30:00Z" };
    expect(isLate(night, "2026-12-22", Date.parse("2026-12-21T23:30:00Z"))).toBe(false);
    expect(isLate(night, "2026-12-22", Date.parse("2026-12-22T08:00:00Z"))).toBe(true);
  });
  it("la fine: quella scritta, adesso, oppure l'ultima serie se era rimasta aperta da ieri", () => {
    const now = Date.parse("2026-12-22T08:00:00Z");
    const w = { status: "in_progress", performed_on: "2026-12-21", started_at: "2026-12-21T18:00:00.000Z" };
    expect(closingTime({ ...w, finished_at: "x" }, [], "2026-12-22", now)).toBe("x");
    expect(closingTime(w, [{ done_at: "2026-12-21T19:00:00.000Z" }], "2026-12-22", now)).toBe("2026-12-21T19:00:00.000Z");
    expect(closingTime({ ...w, performed_on: "2026-12-22" }, [], "2026-12-22", now)).toBe("2026-12-22T08:00:00.000Z");
  });
});

describe("note per due allenamenti", () => {
  const ex = { id: "e", name: "Panca" };
  const w = (id, day, notes = {}) => ({ id, status: "done", performed_on: day, exercise_notes: notes });
  const s = id => ({ workout_id: id, session_exercise_id: "e", exercise_name: "Panca", done_at: "x" });
  const note = w("1", "2026-12-01", { e: "Gomito stretto" });
  const see = (workouts, x = {}) => previousNote({ exercise: ex, workouts, sets: workouts.map(y => s(y.id)), ...x });
  it("si vede nei due allenamenti dopo, poi sparisce", () => {
    expect(see([note])).toMatchObject({ text: "Gomito stretto", left: 2 });
    expect(see([note, w("2", "2026-12-08")])).toMatchObject({ text: "Gomito stretto", left: 1 });
    expect(see([note, w("2", "2026-12-08"), w("3", "2026-12-15")])).toBeNull();
  });
  it("tolta prima: non torna", () => {
    expect(see([note], { dropped: true })).toBeNull();
    expect(see([note, w("2", "2026-12-08", { _drop: { e: true } })])).toBeNull();
    expect(see([note, w("2", "2026-12-08", { _drop: { e: true }, e: "Nuova" })])?.text).toBe("Nuova");
  });
});

describe("cosa manca a fine seduta", () => {
  const blocks = [{ items: [{ id: "a", name: "Panca", sets: 3, film: "ultima" }] }, { items: [{ id: "b", name: "Trazioni", sets: 1, bodyweight: true }, { id: "c", name: "Ab-roller", sets: 1, bodyweight: true, resistance: true }] }];
  const done = (set_index, x = {}) => ({ set_index, done_at: "x", load: 40, reps: 8, ...x });
  const run = (sets, x = {}) => missingItems({ blocks, setsOf: ex => sets[ex.id] || [], ...x }).map(m => `${m.at} ${m.name}: ${m.text}`);
  const full = { a: [done(0), done(1), done(2)], b: [done(0, { load: null })], c: [done(0, { load: null, resistance: "giallo" })] };
  it("tutto compilato: niente", () => expect(run(full, { videosSent: ["Panca"] })).toEqual([]));
  it("serie, ripetizioni, peso, resistenza, video e integratori", () => {
    expect(run({ a: [done(0, { load: null }), done(2, { reps: null })], c: [done(0)] }, { videosSent: [], supplements: ["EAA"] })).toEqual([
      "0 Panca: serie 2 da segnare", "0 Panca: serie 3 senza ripetizioni", "0 Panca: serie 1 senza peso", "0 Panca: video non ancora segnalato al coach",
      "1 Trazioni: nessuna serie segnata", "1 Ab-roller: serie 1 senza resistenza", "null Integrazione: da spuntare: EAA"]);
  });
  it("senza rete non si sa del video: nessun avviso", () => expect(run(full)).toEqual([]));
});

it("recupero in forma breve", () => expect([45, 120, 150, null, ""].map(restShort)).toEqual(['45"', "2'", "2' 30\"", "", ""]));

it("seduta saltata a metà riaperta senza rete: le serie già fatte restano con il loro id", () => {
  const m = new Map();
  const outbox = createOutbox("a", { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
  outbox.putWorkout({ id: "w", status: "in_progress" });
  keepSets(outbox, "w", [{ id: "x", workout_id: "w", set_index: 1, reps: 8 }, { id: "y", workout_id: "altra", set_index: 1 }]);
  expect(Object.keys(outbox.get("w").sets)).toEqual(["x"]);
  outbox.putSet("w", { id: "x", reps: 9 });
  keepSets(outbox, "w", [{ id: "x", workout_id: "w", set_index: 1, reps: 8 }]);
  expect(outbox.get("w").sets.x.reps).toBe(9);
});

it("nota fissa: gli invii dello stesso esercizio non si sorpassano, nemmeno dopo un errore", async () => {
  const seen = [];
  const job = (n, ms, fail) => async () => { await new Promise(r => setTimeout(r, ms)); seen.push(n); if (fail) throw new Error("rete"); };
  await Promise.allSettled([inOrder("k", job(1, 20)), inOrder("k", job(2, 5, true)), inOrder("k", job(3, 0))]);
  expect(seen).toEqual([1, 2, 3]);
});

it("nota fissa con lo spazio del telefono pieno: resta l'ultima, pronta da inviare", () => {
  const old = JSON.stringify({ k: { text: "vecchia" } });
  let full = true, saved = old;
  vi.stubGlobal("localStorage", { getItem: () => saved, setItem: (_k, v) => { if (full) throw new Error("quota"); saved = v; } });
  writeNotes("a", { k: { text: "nuova", pending: true } });
  expect(readNotes("a").k.text).toBe("nuova");
  full = false;
  writeNotes("a", readNotes("a"));
  expect(JSON.parse(saved).k.text).toBe("nuova");
  vi.unstubAllGlobals();
});
