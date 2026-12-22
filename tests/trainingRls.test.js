// Fase 3: chi scrive e chi legge schede, calendario e sedute registrate.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  nutri: "00000000-0000-0000-0000-00000000000e",
  other: "00000000-0000-0000-0000-00000000000f",
};
const email = key => `${key}@test.local`;
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${email(key)}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const uuid = n => `10000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email(key), JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.nutri}', '${ids.other}');
    insert into care_links (athlete_id, professional_id, modules) values
      ('${ids.athlete}', '${ids.coach}', array['training','checkin']),
      ('${ids.athlete}', '${ids.nutri}', array['nutrition','checkin']);`);
});

let programId, sessionId, exerciseRowId;

describe("schede", () => {
  it("il coach con modulo allenamento crea una scheda con sedute ed esercizi", async () => {
    const [ex] = await rows("coach", `insert into exercises (owner_id, name) values ('${ids.coach}', 'Squat') returning id`);
    const [p] = await rows("coach", `insert into programs (athlete_id, professional_id, name) values ('${ids.athlete}', '${ids.coach}', 'Blocco 1') returning id`);
    programId = p.id;
    const [s] = await rows("coach", `insert into program_sessions (program_id, position, name) values ('${programId}', 0, 'A') returning id`);
    sessionId = s.id;
    const [se] = await rows("coach", `insert into session_exercises (session_id, position, exercise_id, name, sets, reps)
      values ('${sessionId}', 0, '${ex.id}', 'Squat', 3, '7-11') returning id`);
    exerciseRowId = se.id;
    expect(exerciseRowId).toBeTruthy();
  });

  it("l'atleta non vede la bozza, la vede dopo l'attivazione insieme a sedute ed esercizi", async () => {
    expect(await rows("athlete", "select id from programs")).toHaveLength(0);
    await rows("coach", "select activate_program($1)", [programId]);
    expect(await rows("athlete", "select id from programs")).toHaveLength(1);
    expect(await rows("athlete", "select id from session_exercises")).toHaveLength(1);
    expect(await rows("athlete", "select name from exercises")).toEqual([{ name: "Squat" }]);
  });

  it("attivare una nuova scheda archivia la precedente", async () => {
    const [p2] = await rows("coach", `insert into programs (athlete_id, professional_id, name) values ('${ids.athlete}', '${ids.coach}', 'Blocco 2') returning id`);
    await rows("coach", "select activate_program($1)", [p2.id]);
    const all = await rows("coach", "select name, status from programs order by name");
    expect(all).toEqual([{ name: "Blocco 1", status: "archived" }, { name: "Blocco 2", status: "active" }]);
    await rows("coach", "select activate_program($1)", [programId]);
  });

  it("il nutrizionista e un coach esterno non scrivono né leggono la scheda", async () => {
    await expect(rows("nutri", `insert into programs (athlete_id, professional_id) values ('${ids.athlete}', '${ids.nutri}')`)).rejects.toThrow();
    expect(await rows("nutri", "select id from programs")).toHaveLength(0);
    expect(await rows("other", "select id from program_sessions")).toHaveLength(0);
    await expect(rows("other", "select activate_program($1)", [programId])).rejects.toThrow(/forbidden/);
  });

  it("l'atleta non modifica la scheda", async () => {
    await rows("athlete", `update session_exercises set sets = 10 where id = '${exerciseRowId}'`);
    expect((await rows("coach", `select sets from session_exercises where id = '${exerciseRowId}'`))[0].sets).toBe(3);
  });
});

describe("sedute registrate", () => {
  const workout = uuid(1);
  const upsertWorkout = status => rows("athlete", `insert into workout_logs (id, athlete_id, program_id, session_id, session_name, performed_on, status)
    values ($1, $2, $3, $4, 'A', '2026-11-30', $5)
    on conflict (id) do update set status = excluded.status, client_updated_at = now()`, [workout, ids.athlete, programId, sessionId, status]);
  const upsertSet = (load, reps) => rows("athlete", `insert into set_logs (id, workout_id, session_exercise_id, exercise_name, set_index, load, reps)
    values ($1, $2, $3, 'Squat', 0, $4, $5)
    on conflict (id) do update set load = excluded.load, reps = excluded.reps`, [uuid(2), workout, exerciseRowId, load, reps]);

  it("reinviare gli stessi dati dal telefono non crea duplicati", async () => {
    await upsertWorkout("in_progress");
    await upsertSet(80, 8);
    await upsertWorkout("done");
    await upsertSet(82.5, 8);
    expect(await rows("athlete", "select status from workout_logs")).toEqual([{ status: "done" }]);
    expect(await rows("athlete", "select load::float, reps from set_logs")).toEqual([{ load: 82.5, reps: 8 }]);
  });

  it("il coach legge le sedute, il nutrizionista e il coach esterno no", async () => {
    expect(await rows("coach", "select id from set_logs")).toHaveLength(1);
    expect(await rows("nutri", "select id from workout_logs")).toHaveLength(0);
    expect(await rows("other", "select id from set_logs")).toHaveLength(0);
  });

  it("nessuno registra sedute a nome dell'atleta", async () => {
    await expect(rows("coach", `insert into workout_logs (id, athlete_id, performed_on) values ('${uuid(9)}', '${ids.athlete}', '2026-11-30')`)).rejects.toThrow();
    await expect(rows("coach", `insert into set_logs (id, workout_id, set_index) values ('${uuid(8)}', '${workout}', 1)`)).rejects.toThrow();
  });

  it("serie aggiunta in seduta: la scrive l'atleta, il coach la legge con il tipo, altri valori rifiutati", async () => {
    await rows("athlete", `insert into set_logs (id, workout_id, session_exercise_id, exercise_name, set_index, load, reps, extra, kind)
      values ('${uuid(20)}', '${workout}', '${exerciseRowId}', 'Squat', 5, 40, 10, true, 'warmup')`);
    expect(await rows("coach", `select extra, kind from set_logs where id = '${uuid(20)}'`)).toEqual([{ extra: true, kind: "warmup" }]);
    expect(await rows("other", `select id from set_logs where id = '${uuid(20)}'`)).toHaveLength(0);
    await expect(rows("athlete", `insert into set_logs (id, workout_id, set_index, kind) values ('${uuid(21)}', '${workout}', 6, 'boh')`)).rejects.toThrow();
    await expect(rows("coach", `update set_logs set kind = 'work' where id = '${uuid(20)}' returning id`)).resolves.toHaveLength(0);
    expect(await rows("athlete", `select kind from set_logs where id = '${uuid(20)}'`)).toEqual([{ kind: "warmup" }]);
    expect(await rows("athlete", "select kind, extra from set_logs where set_index = 0")).toEqual([{ kind: "work", extra: false }]);
  });

  it("unilaterale (19/12 sera): il coach lo segna nella scheda, l'atleta scrive le ripetizioni dell'arto forte", async () => {
    await rows("coach", `update session_exercises set unilateral = true where id = '${exerciseRowId}'`);
    expect(await rows("athlete", `select unilateral from session_exercises where id = '${exerciseRowId}'`)).toEqual([{ unilateral: true }]);
    await expect(rows("athlete", `update session_exercises set unilateral = false where id = '${exerciseRowId}' returning id`)).resolves.toHaveLength(0);
    await rows("athlete", `update set_logs set reps_strong = 10 where id = '${uuid(2)}'`);
    expect(await rows("coach", `select reps, reps_strong from set_logs where id = '${uuid(2)}'`)).toEqual([{ reps: 8, reps_strong: 10 }]);
    expect(await rows("other", `select reps_strong from set_logs where id = '${uuid(2)}'`)).toHaveLength(0);
    await expect(rows("athlete", `update set_logs set reps_strong = -1 where id = '${uuid(2)}'`)).rejects.toThrow();
  });

  it("l'atleta sposta un allenamento; coach e nutrizionista vedono il calendario", async () => {
    await rows("athlete", `insert into schedule_overrides (athlete_id, day, kind) values ('${ids.athlete}', '2026-12-01', 'training')`);
    expect(await rows("coach", "select kind from schedule_overrides")).toHaveLength(1);
    expect(await rows("nutri", "select kind from schedule_overrides")).toHaveLength(1);
    expect(await rows("other", "select kind from schedule_overrides")).toHaveLength(0);
  });

  it("giorno spostato: tipo di giorno alimentare e data di riferimento, scritti solo dall'atleta", async () => {
    await rows("athlete", `insert into schedule_overrides (athlete_id, day, kind, day_type, like_day, source) values ('${ids.athlete}', '2026-12-02', 'training', 'A', '2026-12-01', 'shift')`);
    expect(await rows("nutri", "select day_type, like_day from schedule_overrides where day = '2026-12-02'")).toHaveLength(1);
    await expect(rows("coach", `insert into schedule_overrides (athlete_id, day, kind) values ('${ids.athlete}', '2026-12-03', 'rest')`)).rejects.toThrow();
  });

  it("saltata senza recupero (14/12): l'atleta scrive la riga 'skip', il coach la vede ma non la scrive, altre origini no", async () => {
    await rows("athlete", `insert into schedule_overrides (athlete_id, day, kind, source) values ('${ids.athlete}', '2026-12-05', 'rest', 'skip')`);
    expect(await rows("coach", "select source from schedule_overrides where day = '2026-12-05'")).toEqual([{ source: "skip" }]);
    expect(await rows("other", "select source from schedule_overrides where day = '2026-12-05'")).toHaveLength(0);
    await expect(rows("coach", `insert into schedule_overrides (athlete_id, day, kind, source) values ('${ids.athlete}', '2026-12-06', 'rest', 'skip')`)).rejects.toThrow();
    await expect(rows("athlete", `insert into schedule_overrides (athlete_id, day, kind, source) values ('${ids.athlete}', '2026-12-07', 'rest', 'boh')`)).rejects.toThrow();
  });
});

describe("note per esercizio, macchinari e riscaldamento (4/12)", () => {
  it("la seduta porta le note per esercizio e la scheda il numero di serie di riscaldamento", async () => {
    const w = uuid(40);
    await rows("athlete", `insert into workout_logs (id, athlete_id, performed_on, exercise_notes) values ('${w}', '${ids.athlete}', '2026-12-04', '{"x":"gomito ok"}')`);
    expect((await rows("coach", `select exercise_notes from workout_logs where id = '${w}'`))[0].exercise_notes).toEqual({ x: "gomito ok" });
    await expect(rows("athlete", `update workout_logs set exercise_notes = '[]' where id = '${w}'`)).rejects.toThrow();
    // Riscaldamento effettivo (6/12): lo scrive l'atleta, lo legge il coach, solo come oggetto.
    await rows("athlete", `update workout_logs set warmups = '{"x":[{"load":52.5,"reps":8,"done_at":"2026-12-04T18:00:00Z"}]}' where id = '${w}'`);
    expect((await rows("coach", `select warmups from workout_logs where id = '${w}'`))[0].warmups.x[0]).toMatchObject({ load: 52.5, reps: 8 });
    await expect(rows("athlete", `update workout_logs set warmups = '[]' where id = '${w}'`)).rejects.toThrow();
    await rows("coach", `update session_exercises set warmup_sets = 2 where id = '${exerciseRowId}'`);
    expect((await rows("athlete", `select warmup_sets from session_exercises where id = '${exerciseRowId}'`))[0].warmup_sets).toBe(2);
    await expect(rows("coach", `update session_exercises set warmup_sets = 9 where id = '${exerciseRowId}'`)).rejects.toThrow();
  });

  it("regolazioni macchinari: atleta e coach dell'allenamento scrivono, il nutrizionista e gli estranei no", async () => {
    await rows("athlete", `insert into machine_settings (athlete_id, exercise_key, exercise_name, body) values ('${ids.athlete}', 'leg press', 'Leg press', 'Schienale 3, piedi alti')`);
    await rows("coach", `update machine_settings set body = 'Schienale 4', updated_by = '${ids.coach}' where athlete_id = '${ids.athlete}'`);
    expect(await rows("athlete", "select body from machine_settings")).toEqual([{ body: "Schienale 4" }]);
    expect(await rows("nutri", "select body from machine_settings")).toHaveLength(0);
    expect(await rows("other", "select body from machine_settings")).toHaveLength(0);
    await expect(rows("nutri", `insert into machine_settings (athlete_id, exercise_key, body) values ('${ids.athlete}', 'panca', 'x')`)).rejects.toThrow();
    await expect(rows("other", `insert into machine_settings (athlete_id, exercise_key, body) values ('${ids.athlete}', 'panca', 'x')`)).rejects.toThrow();
    await rows("other", `update machine_settings set body = 'hack' where athlete_id = '${ids.athlete}'`);
    expect(await rows("athlete", "select body from machine_settings")).toEqual([{ body: "Schienale 4" }]);
    // Chi scrive non può fingersi un altro.
    await expect(rows("athlete", `insert into machine_settings (athlete_id, exercise_key, body, updated_by) values ('${ids.athlete}', 'panca', 'x', '${ids.coach}')`)).rejects.toThrow();
  });

  it("arto debole e recupero tra gli arti: li scrive l'atleta, li legge il coach, valori fuori lista rifiutati", async () => {
    // Nota fissa (22/12): la scrive l'atleta, la legge il coach dell'allenamento, nessun altro.
    await rows("athlete", `update machine_settings set pinned_note = 'Gomito stretto', updated_by = '${ids.athlete}' where athlete_id = '${ids.athlete}'`);
    expect(await rows("coach", "select pinned_note from machine_settings")).toEqual([{ pinned_note: "Gomito stretto" }]);
    expect(await rows("nutri", "select pinned_note from machine_settings")).toHaveLength(0);
    await rows("other", `update machine_settings set pinned_note = 'hack' where athlete_id = '${ids.athlete}'`);
    expect(await rows("athlete", "select pinned_note from machine_settings")).toEqual([{ pinned_note: "Gomito stretto" }]);
    await rows("athlete", `update machine_settings set weak_side = 'sx', limb_rest = 30, updated_by = '${ids.athlete}' where athlete_id = '${ids.athlete}'`);
    expect(await rows("coach", "select weak_side, limb_rest from machine_settings")).toEqual([{ weak_side: "sx", limb_rest: 30 }]);
    expect(await rows("nutri", "select weak_side from machine_settings")).toHaveLength(0);
    await expect(rows("athlete", `update machine_settings set weak_side = 'centro', updated_by = '${ids.athlete}' where athlete_id = '${ids.athlete}'`)).rejects.toThrow();
    await expect(rows("athlete", `update machine_settings set limb_rest = 9999, updated_by = '${ids.athlete}' where athlete_id = '${ids.athlete}'`)).rejects.toThrow();
  });
});

describe("gruppo muscolare degli esercizi", () => {
  it("il coach lo imposta, gli altri professionisti non vedono il suo catalogo", async () => {
    const [ex] = await rows("coach", `insert into exercises (owner_id, name, muscle_group) values ('${ids.coach}', 'Croci ai cavi', 'Pettorali') returning id, muscle_group`);
    expect(ex.muscle_group).toBe("Pettorali");
    await rows("coach", `update exercises set muscle_group = 'Deltoidi' where id = '${ex.id}'`);
    expect((await rows("coach", `select muscle_group from exercises where id = '${ex.id}'`))[0].muscle_group).toBe("Deltoidi");
    expect(await rows("other", `select id from exercises where id = '${ex.id}'`)).toHaveLength(0);
    await expect(rows("coach", `update exercises set muscle_group = '' where id = '${ex.id}'`)).rejects.toThrow();
  });
});

describe("attrezzo degli esercizi (10/12)", () => {
  it("il coach lo imposta da una lista chiusa; un altro professionista non tocca il suo catalogo", async () => {
    const [ex] = await rows("coach", `insert into exercises (owner_id, name, equipment) values ('${ids.coach}', 'Rematore', 'Manubri') returning id, equipment`);
    expect(ex.equipment).toBe("Manubri");
    await expect(rows("coach", `update exercises set equipment = 'Trave' where id = '${ex.id}'`)).rejects.toThrow();
    expect(await rows("other", `update exercises set equipment = 'Cavi' where id = '${ex.id}' returning id`)).toHaveLength(0);
  });
});

describe("eliminare una seduta registrata (10/12)", () => {
  const w1 = uuid(201), w2 = uuid(202), s1 = uuid(211);
  const insertWorkout = id => rows("athlete", `insert into workout_logs (id, athlete_id, performed_on, status) values ('${id}', '${ids.athlete}', '2026-12-09', 'done')
    on conflict (id) do update set status = excluded.status`);
  const insertSet = (id, workout) => rows("athlete", `insert into set_logs (id, workout_id, set_index, load, reps) values ('${id}', '${workout}', 0, 50, 8)
    on conflict (id) do update set load = excluded.load`);

  it("l'atleta elimina la sua seduta e le serie se ne vanno con lei", async () => {
    await insertWorkout(w1);
    await insertSet(s1, w1);
    expect(await rows("athlete", `delete from workout_logs where id = '${w1}' returning id`)).toHaveLength(1);
    expect(await rows("athlete", `select id from set_logs where workout_id = '${w1}'`)).toHaveLength(0);
    expect(await rows("coach", `select deleted_by from deleted_workouts where id = '${w1}'`)).toEqual([{ deleted_by: ids.athlete }]);
  });

  it("un reinvio dalla coda del telefono non la fa ricomparire e non dà errore", async () => {
    await insertWorkout(w1);
    await insertSet(s1, w1);
    expect(await rows("athlete", `select id from workout_logs where id = '${w1}'`)).toHaveLength(0);
    expect(await rows("athlete", `select id from set_logs where id = '${s1}'`)).toHaveLength(0);
  });

  it("il coach dell'allenamento la elimina da dentro l'atleta; nutrizionista ed estranei no", async () => {
    await insertWorkout(w2);
    expect(await rows("nutri", `delete from workout_logs where id = '${w2}' returning id`)).toHaveLength(0);
    expect(await rows("other", `delete from workout_logs where id = '${w2}' returning id`)).toHaveLength(0);
    expect(await rows("athlete", `select id from workout_logs where id = '${w2}'`)).toHaveLength(1);
    expect(await rows("coach", `delete from workout_logs where id = '${w2}' returning id`)).toHaveLength(1);
    expect(await rows("nutri", "select id from deleted_workouts")).toHaveLength(0);
    expect(await rows("other", "select id from deleted_workouts")).toHaveLength(0);
  });

  it("nessuno scrive a mano nell'elenco delle sedute eliminate", async () => {
    await expect(rows("athlete", `insert into deleted_workouts (id, athlete_id) values ('${uuid(299)}', '${ids.athlete}')`)).rejects.toThrow();
  });
});
