// Palestra di ogni atleta (Nave 10/12): palestre del coach, cosa c'è in ciascuna, palestra abbinata all'atleta.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-0000000000a1",
  athlete2: "00000000-0000-0000-0000-0000000000a2",
  coach: "00000000-0000-0000-0000-0000000000c1",
  nutri: "00000000-0000-0000-0000-0000000000e1",
  other: "00000000-0000-0000-0000-0000000000f1",
  master: "00000000-0000-0000-0000-0000000000ff",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
let gym, hack, squat, otherGym, otherEx;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.nutri}', '${ids.other}');
    update profiles set is_master = true where id = '${ids.master}';
    insert into care_links (athlete_id, professional_id, modules) values
      ('${ids.athlete}', '${ids.coach}', array['training','checkin']),
      ('${ids.athlete}', '${ids.nutri}', array['nutrition']),
      ('${ids.athlete2}', '${ids.other}', array['training']);`);
  [{ id: hack }] = await rows("coach", `insert into exercises (owner_id, name, equipment) values ('${ids.coach}', 'Hack squat', 'Macchina') returning id`);
  [{ id: squat }] = await rows("coach", `insert into exercises (owner_id, name) values ('${ids.coach}', 'Squat') returning id`);
  [{ id: otherEx }] = await rows("other", `insert into exercises (owner_id, name) values ('${ids.other}', 'Pendulum') returning id`);
  [{ id: otherGym }] = await rows("other", "insert into gyms (name) values ('Palestra di Other') returning id");
});

describe("palestre del coach", () => {
  it("il coach crea le sue; un atleta no", async () => {
    const [g] = await rows("coach", "insert into gyms (name, city) values ('RS Fitness Club', 'Vercelli') returning id, owner_id");
    expect(g.owner_id).toBe(ids.coach);
    gym = g.id;
    await expect(rows("athlete", "insert into gyms (name) values ('Casa mia')")).rejects.toThrow();
    await expect(rows("other", `insert into gyms (owner_id, name) values ('${ids.coach}', 'A nome suo')`)).rejects.toThrow();
  });

  it("un altro coach non le vede né le cambia; il master le legge", async () => {
    expect(await rows("other", `select id from gyms where id = '${gym}'`)).toHaveLength(0);
    expect(await rows("other", `update gyms set name = 'X' where id = '${gym}' returning id`)).toHaveLength(0);
    expect(await rows("master", "select id from gyms")).toHaveLength(2);
  });
});

describe("cosa c'è in palestra", () => {
  it("il coach segna gli esercizi del suo catalogo, non quelli di altri", async () => {
    await rows("coach", `insert into gym_exercises (gym_id, exercise_id, available) values ('${gym}', '${hack}', true), ('${gym}', '${squat}', false)`);
    await expect(rows("coach", `insert into gym_exercises (gym_id, exercise_id, available) values ('${gym}', '${otherEx}', true)`)).rejects.toThrow();
    await expect(rows("coach", `insert into gym_exercises (gym_id, exercise_id, available) values ('${otherGym}', '${hack}', true)`)).rejects.toThrow();
    expect(await rows("coach", "select exercise_id from gym_exercises where available")).toEqual([{ exercise_id: hack }]);
  });

  it("atleta e altro coach non vedono né scrivono; il master legge", async () => {
    expect(await rows("athlete", "select * from gym_exercises")).toHaveLength(0);
    expect(await rows("other", "select * from gym_exercises")).toHaveLength(0);
    await expect(rows("other", `insert into gym_exercises (gym_id, exercise_id, available) values ('${gym}', '${hack}', false)`)).rejects.toThrow();
    expect(await rows("other", `update gym_exercises set available = false where gym_id = '${gym}' returning gym_id`)).toHaveLength(0);
    expect(await rows("master", "select * from gym_exercises")).toHaveLength(2);
  });
});

describe("palestra dell'atleta", () => {
  it("il coach la abbina a un suo atleta, solo con una sua palestra", async () => {
    await rows("coach", `update care_links set gym_id = '${gym}' where athlete_id = '${ids.athlete}' and professional_id = '${ids.coach}'`);
    await expect(rows("coach", `update care_links set gym_id = '${otherGym}' where athlete_id = '${ids.athlete}' and professional_id = '${ids.coach}'`)).rejects.toThrow(/gym_not_yours/);
    // Il nutrizionista non può abbinare la palestra del coach al suo collegamento.
    await expect(rows("nutri", `update care_links set gym_id = '${gym}' where athlete_id = '${ids.athlete}' and professional_id = '${ids.nutri}'`)).rejects.toThrow(/gym_not_yours/);
  });

  it("l'atleta legge il nome della sua palestra ma non la cambia", async () => {
    expect(await rows("athlete", "select name from gyms")).toEqual([{ name: "RS Fitness Club" }]);
    expect(await rows("athlete", `update gyms set name = 'X' returning id`)).toHaveLength(0);
    expect(await rows("athlete", `update care_links set gym_id = null where athlete_id = '${ids.athlete}' returning id`)).toHaveLength(0);
    expect(await rows("athlete2", "select id from gyms")).toHaveLength(0);
  });

  it("eliminare la palestra la toglie dall'atleta e dalle disponibilità", async () => {
    await rows("coach", `delete from gyms where id = '${gym}'`);
    expect(await rows("coach", `select gym_id from care_links where athlete_id = '${ids.athlete}'`)).toEqual([{ gym_id: null }]);
    expect(await rows("master", "select * from gym_exercises")).toHaveLength(0);
  });
});

describe("Nave Test al RS Fitness Club Vercelli", () => {
  it("la migrazione abbina la palestra e gli esercizi della scheda; dal 14/12 l'attrezzatura è quella vera e i segni solo dalle schede", async () => {
    const seed = new PGlite();
    await seed.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
    const files = readdirSync("supabase/migrations").sort();
    const last = files.indexOf("20261210007000_palestre.sql");
    for (const f of files.slice(0, last)) await seed.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
    const coach = ids.coach, athlete = ids.athlete;
    await seed.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'rugge@test.it', '{}'), ($2, 'nave@test.it', '{}')", [coach, athlete]);
    await seed.exec(`update profiles set role = 'professional' where id = '${coach}';
      insert into care_links (athlete_id, professional_id, modules) values ('${athlete}', '${coach}', array['training']);
      insert into exercises (id, owner_id, name) values ('20000000-0000-0000-0000-000000000001', '${coach}', 'Panca piana');
      insert into programs (id, athlete_id, professional_id, name, status) values ('30000000-0000-0000-0000-000000000001', '${athlete}', '${coach}', 'Upper/Lower', 'active');
      insert into program_sessions (id, program_id, name, position) values ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Upper', 0);
      insert into session_exercises (session_id, exercise_id, name, position) values ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Panca piana', 0);`);
    for (const f of files.slice(last)) await seed.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
    const { rows: got } = await seed.query(`select g.name, g.city, e.name ex, ge.available from care_links l join gyms g on g.id = l.gym_id
      join gym_exercises ge on ge.gym_id = g.id join exercises e on e.id = ge.exercise_id order by e.name`);
    expect(got).toEqual([
      { name: "RS Fitness Club", city: "Vercelli", ex: "Panca piana", available: true },
    ]);
    const { rows: eq } = await seed.query("select item from gym_equipment order by item");
    const items = eq.map(r => r.item);
    expect(items).toHaveLength(33);
    // Il catalogo tiene solo gli esercizi delle schede: l'hack squat del 10/12 non c'è più.
    const { rows: cat } = await seed.query("select name from exercises order by name");
    expect(cat).toEqual([{ name: "Panca piana" }]);
    expect(items).toEqual(expect.arrayContaining(["tapis_roulant", "high_row", "seal_row", "crunch_board", "manubri", "sbarra"]));
    expect(items).not.toEqual(expect.arrayContaining(["hack_squat"]));
    expect(items.some(i => ["pectoral", "arm_machine", "parallele", "elastici"].includes(i))).toBe(false);
  }, 30000); // applica tutte le migrazioni su un database nuovo: su GitHub supera i 5 s di default (14/12)
});
