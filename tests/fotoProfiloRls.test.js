// Foto profilo: la carica solo la persona nella propria cartella; la vedono lei, chi ha un collegamento
// attivo con lei (coach ↔ atleta) e il master. Gli altri atleti dello stesso coach no.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  coach: "00000000-0000-0000-0000-00000000000c",
  anna: "00000000-0000-0000-0000-0000000000a1",
  bruno: "00000000-0000-0000-0000-0000000000a2",
  ex: "00000000-0000-0000-0000-0000000000a3",
  master: "00000000-0000-0000-0000-0000000000ff",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const put = (key, owner, file = "f.jpg") => rows(key, "insert into storage.objects (bucket_id, name) values ('avatars', $1) returning name", [`${ids[owner]}/${file}`]);
const seen = key => rows(key, "select name from storage.objects where bucket_id = 'avatars' order by name").then(r => r.map(x => x.name.split("/")[0]).sort());

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id = '${ids.coach}';
    update profiles set is_master = true where id = '${ids.master}';
    insert into care_links (athlete_id, professional_id) values ('${ids.anna}', '${ids.coach}'), ('${ids.bruno}', '${ids.coach}');
    insert into care_links (athlete_id, professional_id, status) values ('${ids.ex}', '${ids.coach}', 'ended');`);
});

describe("foto profilo", () => {
  it("ognuno carica solo nella propria cartella", async () => {
    await put("anna", "anna");
    await put("coach", "coach");
    await put("ex", "ex");
    await expect(put("anna", "bruno")).rejects.toThrow();
    await expect(put("coach", "anna", "g.jpg")).rejects.toThrow();
  });

  it("il percorso nel profilo deve stare nella propria cartella e lo cambia solo la persona", async () => {
    await rows("anna", "update profiles set avatar_path = $1 where id = $2", [`${ids.anna}/f.jpg`, ids.anna]);
    await expect(rows("anna", "update profiles set avatar_path = $1 where id = $2", [`${ids.bruno}/f.jpg`, ids.anna])).rejects.toThrow();
    expect(await rows("anna", "update profiles set avatar_path = null where id = $1 returning id", [ids.bruno])).toEqual([]);
    expect((await rows("coach", "select avatar_path from profiles where id = $1", [ids.anna]))[0].avatar_path).toBe(`${ids.anna}/f.jpg`);
  });

  it("la vedono sé stessi, il coach collegato e il master; non gli altri atleti né chi non è più seguito", async () => {
    expect(await seen("anna")).toEqual([ids.anna, ids.coach].sort());
    expect(await seen("bruno")).toEqual([ids.coach]);
    expect(await seen("coach")).toEqual([ids.anna, ids.coach].sort());
    expect(await seen("master")).toEqual([ids.anna, ids.coach, ids.ex].sort());
    expect(await seen("ex")).toEqual([ids.ex]);
  });

  it("solo la persona può togliere la propria foto", async () => {
    expect(await rows("coach", "delete from storage.objects where name = $1 returning name", [`${ids.anna}/f.jpg`])).toEqual([]);
    expect(await rows("anna", "delete from storage.objects where name = $1 returning name", [`${ids.anna}/f.jpg`])).toHaveLength(1);
  });
});
