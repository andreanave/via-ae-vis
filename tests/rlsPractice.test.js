// practice_settings: ogni studio e ogni coach ha le sue regole, nessuno vede o cambia quelle degli altri.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const id = n => `00000000-0000-0000-0000-0000000000${n}`;
const ids = { owner: id("a1"), member: id("a2"), other: id("b1"), solo: id("c1"), athlete: id("d1"), stranger: id("d2"), master: id("ff") };
const S1 = id("51"), S2 = id("52");
let db;
const as = async (key, fn) => {
  await db.exec(`set role ${key === "anon" ? "anon" : "authenticated"}; select set_config('request.jwt.claim.sub', '${ids[key] || ""}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = (key, sql) => as(key, async () => (await db.query(sql)).rows);
const rules = async (key, target) => (await rows(key, `select practice_for(${target ? `'${target}'` : ""}) r`))[0].r;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, uid] of Object.entries(ids)) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [uid, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.owner}', '${ids.member}', '${ids.other}', '${ids.solo}');
    update profiles set is_master = true where id = '${ids.master}';
    insert into studios (id, name, created_by) values ('${S1}', 'Uno', '${ids.master}'), ('${S2}', 'Due', '${ids.master}');
    insert into studio_members (studio_id, profile_id, role) values ('${S1}', '${ids.owner}', 'owner'), ('${S1}', '${ids.member}', 'member'), ('${S2}', '${ids.other}', 'owner'), ('${S1}', '${ids.athlete}', 'member');
    insert into care_links (athlete_id, professional_id, studio_id, modules, status) values
      ('${ids.athlete}', '${ids.member}', '${S1}', array['training'], 'active'), ('${ids.athlete}', '${ids.other}', '${S2}', array['nutrition'], 'active');`);
});

describe("regole di studio e coach", () => {
  it("il titolare scrive quelle dello studio, ogni coach le sue", async () => {
    await rows("owner", `insert into practice_settings (studio_id, settings) values ('${S1}', '{"training":{"rmBonus":3,"newSets":4},"nutrition":{"tolFat":9}}')`);
    await rows("member", `insert into practice_settings (professional_id, settings) values ('${ids.member}', '{"training":{"rmBonus":4}}')`);
    await rows("other", `insert into practice_settings (studio_id, settings) values ('${S2}', '{"training":{"newSets":7},"nutrition":{"swaps":"agreed"}}')`);
    expect(await rules("owner")).toEqual({ training: { rmBonus: 3, newSets: 4 }, nutrition: { tolFat: 9 } });
    expect(await rules("member")).toEqual({ training: { rmBonus: 4, newSets: 4 }, nutrition: { tolFat: 9 } });
    expect(await rules("solo")).toEqual({ training: {}, nutrition: {} });
  });
  it("ognuno vede solo le righe che lo riguardano", async () => {
    const seen = async key => (await rows(key, "select 1 from practice_settings")).length;
    expect(await seen("owner")).toBe(1); // lo studio, non quelle personali del collega
    expect(await seen("member")).toBe(2);
    expect(await seen("other")).toBe(1);
    for (const key of ["solo", "athlete", "stranger"]) expect(await seen(key)).toBe(0); // l'atleta è anche in studio_members
    expect(await seen("master")).toBe(3);
    await expect(rows("anon", "select 1 from practice_settings")).rejects.toThrow();
  });
  it("nessuno scrive per altri", async () => {
    for (const key of ["member", "other", "athlete", "solo"]) {
      expect(await rows(key, `update practice_settings set settings = '{}' where studio_id = '${S1}' returning id`)).toHaveLength(0);
      expect(await rows(key, `delete from practice_settings where studio_id = '${S1}' returning id`)).toHaveLength(0);
    }
    await expect(rows("other", `insert into practice_settings (professional_id) values ('${ids.solo}')`)).rejects.toThrow(/row-level security/);
    await expect(rows("athlete", `insert into practice_settings (professional_id) values ('${ids.athlete}')`)).rejects.toThrow(/row-level security/);
    await expect(rows("member", `update practice_settings set studio_id = '${S1}', professional_id = null where professional_id = '${ids.member}'`)).rejects.toThrow();
    await expect(rows("solo", `insert into practice_settings (professional_id, settings) values ('${ids.solo}', '[]')`)).rejects.toThrow();
  });
  it("l'atleta con due professionisti prende l'allenamento da uno e l'alimentazione dall'altro", async () => {
    expect(await rules("athlete")).toEqual({ training: { rmBonus: 4, newSets: 4 }, nutrition: { swaps: "agreed" } });
    expect(await rules("stranger")).toEqual({ training: {}, nutrition: {} });
  });
  it("le regole di un altro le legge solo il master", async () => {
    expect(await rules("other", ids.athlete)).toEqual({});
    expect(await rules("member", ids.other)).toEqual({});
    expect(await rules("master", ids.athlete)).toEqual(await rules("athlete"));
    await expect(rows("member", `select practice_of('${ids.other}')`)).rejects.toThrow(/permission denied/);
    await expect(rows("anon", "select practice_for()")).rejects.toThrow(/permission denied/);
  });
  it("con le regole uguali per tutti, quelle del coach non contano (ma restano salvate)", async () => {
    await rows("owner", `update practice_settings set settings = settings || '{"locked":true}' where studio_id = '${S1}'`);
    expect((await rules("member")).training).toEqual({ rmBonus: 3, newSets: 4 });
    expect((await rules("athlete")).training).toEqual({ rmBonus: 3, newSets: 4 });
    await rows("owner", `update practice_settings set settings = settings - 'locked' where studio_id = '${S1}'`);
    expect((await rules("member")).training.rmBonus).toBe(4);
  });
  it("si sa chi ha cambiato e il master può farlo per uno studio", async () => {
    await rows("master", `update practice_settings set settings = '{}' where studio_id = '${S2}'`);
    const [r] = (await db.query(`select updated_by from practice_settings where studio_id = '${S2}'`)).rows;
    expect(r.updated_by).toBe(ids.master);
  });
});
