// Attrezzatura delle palestre (Nave 12/12): chi la vede e chi la cambia.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-0000000000a1",
  athlete2: "00000000-0000-0000-0000-0000000000a2",
  coach: "00000000-0000-0000-0000-0000000000c1",
  other: "00000000-0000-0000-0000-0000000000f1",
  master: "00000000-0000-0000-0000-0000000000ff",
};
let db, gym, home;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql) => as(key, async () => (await db.query(sql)).rows);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.other}');
    update profiles set is_master = true where id = '${ids.master}';
    insert into care_links (athlete_id, professional_id, modules) values
      ('${ids.athlete}', '${ids.coach}', array['training']), ('${ids.athlete2}', '${ids.coach}', array['training']);`);
  [{ id: gym }] = await rows("coach", "insert into gyms (name) values ('RS Fitness Club') returning id");
  [{ id: home }] = await rows("coach", "insert into gyms (name, kind) values ('Casa di Nave', 'casa') returning id");
});

describe("attrezzatura", () => {
  it("il coach la segna nelle sue palestre e home gym", async () => {
    await rows("coach", `insert into gym_equipment (gym_id, item) values ('${gym}', 'cavi'), ('${gym}', 'hack_squat'), ('${home}', 'manubri')`);
    expect(await rows("coach", `select kind from gyms where id = '${home}'`)).toEqual([{ kind: "casa" }]);
    await expect(rows("coach", `insert into gym_equipment (gym_id, item) values ('${gym}', 'Hack Squat!')`)).rejects.toThrow();
    await expect(rows("coach", "insert into gyms (name, kind) values ('X', 'garage')")).rejects.toThrow();
  });
  it("un altro coach e gli atleti non la cambiano", async () => {
    await expect(rows("other", `insert into gym_equipment (gym_id, item) values ('${gym}', 'manubri')`)).rejects.toThrow();
    await expect(rows("athlete", `insert into gym_equipment (gym_id, item) values ('${home}', 'panca')`)).rejects.toThrow();
    expect(await rows("other", "select * from gym_equipment")).toHaveLength(0);
    expect(await rows("athlete", `delete from gym_equipment where gym_id = '${home}' returning item`)).toHaveLength(0);
  });
  it("l'atleta legge solo l'attrezzatura di dove si allena; il master tutto", async () => {
    await rows("coach", `update care_links set gym_id = '${home}' where athlete_id = '${ids.athlete}'`);
    expect(await rows("athlete", "select item from gym_equipment")).toEqual([{ item: "manubri" }]);
    expect(await rows("athlete2", "select item from gym_equipment")).toHaveLength(0);
    expect(await rows("master", "select item from gym_equipment")).toHaveLength(3);
  });
  it("l'esercizio può dire cosa gli serve", async () => {
    const [e] = await rows("coach", `insert into exercises (owner_id, name, needs) values ('${ids.coach}', 'Pull-down sagittale', array['lat_machine']) returning needs`);
    expect(e.needs).toEqual(["lat_machine"]);
  });
  it("eliminare la palestra cancella l'attrezzatura", async () => {
    await rows("coach", `delete from gyms where id = '${gym}'`);
    expect(await rows("master", `select * from gym_equipment where gym_id = '${gym}'`)).toHaveLength(0);
  });
});
