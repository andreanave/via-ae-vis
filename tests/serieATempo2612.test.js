// Serie a tempo (Nave 26/12): i secondi del plank si leggono come secondi e non entrano nel volume in kg.
import { createOutbox } from "../src/lib/trainingOutbox.js";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { isTimedReps, isTimedSet, repsUnit, setVolume } from "../src/lib/timedSets.js";
import { workoutRecap } from "../src/lib/workoutRecap.js";
import { exerciseHistory } from "../src/lib/exerciseHistory.js";
import { groupWeekly } from "../src/lib/groupVolume.js";
import { monthStats } from "../src/lib/monthReport.js";
import { setVerdict } from "../src/lib/workoutTrend.js";
import { buildSheets } from "../src/lib/dataExport.js";

const TIMED = ["30-60 s", "45-75 s", "30\"", "30''", "40 sec", "30 s", "20-30 secondi per lato", "30 s-60 s"];
const REPS = ["", null, "8", "8-12", "15 RM", "max", "100 @ BW / 30s", "3 serie", "2 min"];

describe("riconoscere una serie a tempo", () => {
  it("dal testo delle ripetizioni", () => {
    for (const t of TIMED) expect(isTimedReps(t), t).toBe(true);
    for (const t of REPS) expect(isTimedReps(t), String(t)).toBe(false);
  });
  it("con righe diverse vale quella della serie", () => {
    const ex = { reps: "8-10", set_details: [{ reps: "8-10" }, { reps: "30 s" }] };
    expect([isTimedSet(ex, 0), isTimedSet(ex, 1)]).toEqual([false, true]);
  });
});

describe("conti e testi", () => {
  const workout = { id: "w", status: "done", performed_on: "2026-12-26", session_name: "Lower" };
  const set = (id, name, load, reps, extra = {}) => ({ id, workout_id: "w", session_exercise_id: name, exercise_name: name, set_index: 0, load, reps, kind: "work", done_at: "2026-12-26T11:00:00Z", ...extra });
  const sets = [set("a", "Plank", 50, 30, { timed: true }), set("b", "Leg-curl", 125, 10)];

  it("volume e ripetizioni contano solo le serie a ripetizioni", () => {
    expect(sets.map(setVolume)).toEqual([0, 1250]);
    const r = workoutRecap({ workout, workouts: [workout], sets, exercises: [{ id: "Plank", name: "Plank" }, { id: "Leg-curl", name: "Leg-curl" }] });
    expect(r).toMatchObject({ volume: 1250, reps: 10, sets: 2 });
    expect(r.exercises[0].bestText).toBe("50 kg × 30\u00a0s");
    expect(monthStats([workout], sets, "2026-12")).toMatchObject({ volume: 1250, sets: 2 });
    const g = groupWeekly({ workouts: [workout], sets, catalog: [], today: "2026-12-26", weeks: 1 }).groups[0];
    expect([g.sets, g.reps]).toEqual([[2], [10]]);
  });
  it("storico dell'esercizio senza massimale né volume", () => {
    const h = exerciseHistory([workout], sets, "plank").sessions[0];
    expect(h).toMatchObject({ timed: true, e1rm: null, volume: 0, reps: 30 });
  });
  it("con meno carico e più secondi nessun giudizio", () => {
    expect(setVerdict(sets[0], { ...sets[0], load: 60, reps: 20 })).toBeNull();
    expect(setVerdict(sets[0], { ...sets[0], load: 40 })).toBe("up");
  });
  it("testo con l'unità", () => expect([repsUnit(sets[0]), repsUnit(sets[1]), repsUnit({ timed: true, reps: null })]).toEqual(["30\u00a0s", "10", "—"]));
  it("nel file Excel i secondi hanno la loro colonna", () => {
    const [sheet] = buildSheets({ profiles: [], links: [], programs: [], workouts: [{ ...workout, athlete_id: "x" }], sets }, { sections: ["serie"] });
    const col = h => sheet.columns.findIndex(c => c.header === h);
    const plank = sheet.rows.find(r => r.includes("Plank"));
    expect([plank[col("Ripetizioni")], plank[col("Secondi")], plank[col("Volume (kg)")]]).toEqual([null, 30, null]);
  });
});

describe("database", () => {
  const ath = "00000000-0000-0000-0000-00000000000a", coach = "00000000-0000-0000-0000-00000000000c";
  const id = n => `10000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
  const FILE = "20261226150000_serie_a_tempo.sql";
  let db;
  const timed = async n => (await db.query("select timed, reps, load from set_logs where id = $1", [id(n)])).rows[0];
  const insert = (n, ex, name, i) => db.query(`insert into set_logs (id, workout_id, session_exercise_id, exercise_name, set_index, load, reps, done_at)
    values ($1, $2, $3, $4, $5, 50, 30, now()) on conflict (id) do update set reps = excluded.reps`, [id(n), id(4), ex, name, i]);

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
    const files = readdirSync("supabase/migrations").sort();
    for (const f of files.filter(x => x < FILE)) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
    for (const [u, n] of [[ath, "a"], [coach, "c"]]) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}')", [u, `${n}@test.local`]);
    await db.exec(`update profiles set role = 'professional' where id = '${coach}';
      insert into care_links (athlete_id, professional_id, modules) values ('${ath}', '${coach}', array['training']);
      insert into programs (id, athlete_id, professional_id, name, status) values ('${id(1)}', '${ath}', '${coach}', 'P', 'active');
      insert into program_sessions (id, program_id, position, name) values ('${id(2)}', '${id(1)}', 0, 'Lower');
      insert into session_exercises (id, session_id, position, name, sets, reps) values
        ('${id(31)}', '${id(2)}', 0, 'Plank', 1, '30-60 s'), ('${id(32)}', '${id(2)}', 1, 'Squat', 3, '7-10');
      insert into workout_logs (id, athlete_id, program_id, session_id, performed_on, status) values ('${id(4)}', '${ath}', '${id(1)}', '${id(2)}', '2026-12-26', 'in_progress');`);
    // Serie già registrate prima della migrazione.
    await insert(51, id(31), "Plank", 0);
    await insert(52, id(32), "Squat", 0);
    for (const f of files.filter(x => x >= FILE)) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  });

  it("le serie già fatte prendono l'indicazione e i numeri restano quelli", async () => {
    expect(await timed(51)).toEqual({ timed: true, reps: 30, load: "50" });
    expect((await timed(52)).timed).toBe(false);
  });
  it("l'atleta registra una serie nuova, anche in un bonus, e il server riconosce i secondi", async () => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ath}', false);`);
    try {
      await insert(53, id(31), "Plank", 1);
      await insert(54, id(32), "Squat", 1);
      await insert(55, null, " plank ", 0);
      await insert(56, null, "Curl", 0);
    } finally { await db.exec("reset role;"); }
    expect(await Promise.all([53, 54, 55, 56].map(async n => (await timed(n)).timed))).toEqual([true, false, true, false]);
  });
  it("se il coach passa alle ripetizioni, le serie già fatte restano in secondi", async () => {
    await db.exec(`update session_exercises set reps = '10' where id = '${id(31)}'`);
    await insert(53, id(31), "Plank", 1);
    expect((await timed(53)).timed).toBe(true);
  });
  it("stessa regola dell'app, e il bot scrive i secondi", async () => {
    for (const t of [...TIMED, ...REPS]) expect((await db.query("select is_timed_reps($1) t", [t])).rows[0].t, String(t)).toBe(isTimedReps(t));
    expect((await db.query("select telegram_sets_text($1, $2) t", [id(4), id(31)])).rows[0].t).toBe("50×30 s · 50×30 s");
  });
});

describe("serie a tempo dopo l'invio dal telefono", () => {
  it("la copia sul telefono tiene i secondi decisi dal server, che dall'app non partono mai", async () => {
    const store = new Map([["app.training.cache.a", JSON.stringify({ workouts: [], sets: [] })]]);
    const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
    const out = createOutbox("a", storage), server = { workout_logs: [], set_logs: [] };
    const client = { from: t => ({
      upsert: async rows => { server[t] = [rows].flat(); return { error: null }; },
      delete: () => ({ in: async () => ({ error: null }) }),
      select: cols => ({ eq: async () => ({ error: null, data: server[t].map(r => {
        const row = t === "set_logs" ? { ...r, timed: true } : r;
        return cols === "*" ? row : Object.fromEntries(cols.split(", ").map(c => [c, row[c]]));
      }) }) }),
    }) };
    out.putWorkout({ id: "w", athlete_id: "a", performed_on: "2026-12-26", status: "done" });
    out.putSet("w", { id: "s", exercise_name: "Plank", set_index: 0, load: 50, reps: 30, timed: true, done_at: "x" });
    await out.flush(client);
    expect(server.set_logs[0]).not.toHaveProperty("timed");
    expect(JSON.parse(store.get("app.training.cache.a")).sets).toEqual([expect.objectContaining({ id: "s", timed: true })]);
  });
});
