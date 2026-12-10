// Resistenza per gli esercizi a corpo libero (Nave 10/12): Ab roller con elastico, plank con zavorra in kg.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { setRow } from "../src/lib/trainingOutbox.js";
import { setLoadText } from "../src/lib/workoutRecap.js";
import { suggestedSet } from "../src/lib/trainingRotation.js";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  other: "00000000-0000-0000-0000-00000000000f",
};
const MIGRATION = "supabase/migrations/20261210006000_resistenza_corpo_libero.sql";
let db, sessionId, abId, plankId;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${key}@test.local', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const uuid = n => `20000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.other}');
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['training']);`);
  const [p] = await rows("coach", `insert into programs (athlete_id, professional_id, name) values ('${ids.athlete}', '${ids.coach}', 'Upper') returning id`);
  const [s] = await rows("coach", `insert into program_sessions (program_id, position, name) values ('${p.id}', 0, 'Upper 2') returning id`);
  sessionId = s.id;
  [{ id: abId }] = await rows("coach", `insert into session_exercises (session_id, position, name, sets) values ('${sessionId}', 0, 'Ab-roller', 2) returning id`);
  [{ id: plankId }] = await rows("coach", `insert into session_exercises (session_id, position, name, sets, bodyweight) values ('${sessionId}', 1, 'Plank', 3, true) returning id`);
  await rows("coach", "select activate_program($1)", [p.id]);
});

describe("resistenza a corpo libero", () => {
  it("le righe di Ab roller già in scheda passano a corpo libero con resistenza, il plank resta a zavorra", async () => {
    await db.exec(readFileSync(MIGRATION, "utf8").split("-- Le righe")[1].replace(/^[^\n]*\n/, ""));
    const list = await rows("athlete", "select name, bodyweight, resistance from session_exercises order by position");
    expect(list).toEqual([
      { name: "Ab-roller", bodyweight: true, resistance: true },
      { name: "Plank", bodyweight: true, resistance: false },
    ]);
  });

  it("l'atleta scrive la resistenza della serie, il suo coach la legge, un altro professionista no", async () => {
    await rows("athlete", `insert into workout_logs (id, athlete_id, session_id, session_name, performed_on, status)
      values ('${uuid(1)}', '${ids.athlete}', '${sessionId}', 'Upper 2', '2026-12-10', 'done')`);
    await rows("athlete", `insert into set_logs (id, workout_id, session_exercise_id, exercise_name, set_index, reps, resistance, done_at)
      values ('${uuid(2)}', '${uuid(1)}', '${abId}', 'Ab-roller', 0, 14, 'elastico giallo 5 kg', now())`);
    expect(await rows("coach", "select resistance, reps from set_logs")).toEqual([{ resistance: "elastico giallo 5 kg", reps: 14 }]);
    expect(await rows("other", "select resistance from set_logs")).toHaveLength(0);
  });

  it("una resistenza troppo lunga viene rifiutata", async () => {
    await expect(rows("athlete", `insert into set_logs (id, workout_id, session_exercise_id, set_index, resistance)
      values ('${uuid(3)}', '${uuid(1)}', '${plankId}', 0, '${"x".repeat(61)}')`)).rejects.toThrow();
  });
});

describe("resistenza nella seduta", () => {
  it("viaggia con la serie verso il server, vuota se non scritta", () => {
    expect(setRow({ id: "a", resistance: "giallo", loadText: "x" })).toMatchObject({ resistance: "giallo" });
    expect(setRow({ id: "b" }).resistance).toBeNull();
  });

  it("la volta dopo viene proposta la stessa resistenza", () => {
    const prev = { sets: [{ set_index: 0, load: null, reps: 14, resistance: "elastico giallo" }] };
    expect(suggestedSet(prev, 1, { bodyweight: true })).toEqual({ load: 0, reps: 14, resistance: "elastico giallo" });
  });

  it("il testo del carico mostra la resistenza, la zavorra o il corpo libero", () => {
    expect(setLoadText({ resistance: "elastico giallo 5 kg", load: null })).toBe("elastico giallo 5 kg");
    expect(setLoadText({ load: 10 }, { bodyweight: true })).toBe("+10 kg");
    expect(setLoadText({ load: 0 }, { bodyweight: true })).toBe("corpo libero");
    expect(setLoadText({ load: 62.5 })).toBe("62,5 kg");
  });
});

describe("video da caricare dal mattino", async () => {
  const { videoReminders } = await import("../src/features/athlete/TodayHome.jsx");
  const session = { id: "s2", name: "Upper 2", exercises: [{ id: "e1", name: "Trazioni", film: "di lato" }, { id: "e2", name: "Panca" }, { id: "e3", name: "Ab-roller", film: "ultima serie" }] };
  const training = { program: { sessions: [session] }, workouts: [] };
  const today = "2026-12-10";

  it("nel giorno di allenamento le voci compaiono prima di iniziare la seduta", () => {
    const list = videoReminders({ training, sent: [], today, planned: { session } });
    expect(list.map(v => v.ex.name)).toEqual(["Trazioni", "Ab-roller"]);
    expect(list[0].w).toMatchObject({ performed_on: today, session_name: "Upper 2" });
  });

  it("a seduta finita restano le stesse voci, senza doppioni, e spariscono quando il video è mandato", () => {
    const done = { ...training, workouts: [{ id: "w1", session_id: "s2", session_name: "Upper 2", performed_on: today, status: "done" }] };
    expect(videoReminders({ training: done, sent: [], today, planned: { session } })).toHaveLength(2);
    const sent = [{ type: "video", exercise: "Trazioni", day: today }];
    expect(videoReminders({ training: done, sent, today, planned: null }).map(v => v.ex.name)).toEqual(["Ab-roller"]);
  });

  it("nei giorni di riposo niente voci nuove", () => {
    expect(videoReminders({ training, sent: [], today, planned: null })).toEqual([]);
  });
});

describe("riepilogo di fine seduta", async () => {
  const { workoutRecap, mondayOf } = await import("../src/lib/workoutRecap.js");
  const ex = [{ id: "a", name: "Curl", bodyweight: false }, { id: "b", name: "Trazioni", bodyweight: true }, { id: "c", name: "Ab-roller", bodyweight: true, resistance: true }];
  const workouts = [
    { id: "w0", status: "done", performed_on: "2026-12-03", session_id: "s" },
    { id: "w1", status: "done", performed_on: "2026-12-08", session_id: "s" },
    { id: "w2", status: "done", performed_on: "2026-12-10", session_id: "s", finished_at: "2026-12-10T20:00:00Z" },
  ];
  const st = (id, w, e, i, load, reps, extra = {}) => ({ id, workout_id: w, session_exercise_id: e, exercise_name: ex.find(x => x.id === e).name, set_index: i, load, reps, done_at: "x", ...extra });
  const sets = [
    st("p1", "w1", "a", 0, 32.5, 10),
    st("1", "w2", "a", 0, 35, 9), st("2", "w2", "a", 1, 35, 8), st("3", "w2", "a", 2, 30, 12),
    st("r", "w2", "a", 3, 20, 12, { kind: "warmup" }),
    st("4", "w2", "b", 0, 0, 15), st("5", "w2", "b", 1, 0, 12),
    st("6", "w2", "c", 0, null, 14, { resistance: "elastico giallo" }), st("7", "w2", "c", 1, null, 12, { resistance: "elastico giallo" }),
    st("8", "w2", "c", 2, null, 10, { done_at: null }),
  ];
  const r = workoutRecap({ workout: workouts[2], workouts, sets, exercises: ex });

  it("conta peso, serie e ripetizioni solo delle serie allenanti fatte", () => {
    expect(r.volume).toBe(35 * 9 + 35 * 8 + 30 * 12);
    expect(r.sets).toBe(7);
    expect(r.reps).toBe(9 + 8 + 12 + 15 + 12 + 14 + 12);
  });

  it("miglior serie per esercizio, con il record solo se il carico è salito", () => {
    expect(r.exercises.map(e => [e.count, e.name, e.bestText, e.record])).toEqual([
      [3, "Curl", "35 kg × 9", true],
      [2, "Trazioni", "15 ripetizioni", false],
      [2, "Ab-roller", "elastico giallo × 14", false],
    ]);
  });

  it("numero dell'allenamento e della settimana (da lunedì)", () => {
    expect(mondayOf("2026-12-10")).toBe("2026-12-07");
    expect(r.localCount).toBe(3);
    expect(r.weekCount).toBe(2);
  });
});
