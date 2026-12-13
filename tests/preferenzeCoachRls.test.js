// Preferenze del coach (13/12): le cambia solo il coach stesso; un atleta non tocca quelle del coach.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  coach: "00000000-0000-0000-0000-00000000000c",
  altro: "00000000-0000-0000-0000-00000000000d",
  anna: "00000000-0000-0000-0000-0000000000a1",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.altro}');
    insert into care_links (athlete_id, professional_id) values ('${ids.anna}', '${ids.coach}');`);
});

describe("preferenze del coach", () => {
  it("il coach salva le proprie preferenze", async () => {
    const r = await rows("coach", "update profiles set coach_prefs = $1 where id = $2 returning coach_prefs", [{ planAgeProgram: false, reportWeeks: 4 }, ids.coach]);
    expect(r[0].coach_prefs).toEqual({ planAgeProgram: false, reportWeeks: 4 });
  });

  it("nessun altro le cambia", async () => {
    expect(await rows("anna", "update profiles set coach_prefs = '{}' where id = $1 returning id", [ids.coach])).toEqual([]);
    expect(await rows("altro", "update profiles set coach_prefs = '{}' where id = $1 returning id", [ids.coach])).toEqual([]);
    const [p] = await rows("coach", "select coach_prefs from profiles where id = $1", [ids.coach]);
    expect(p.coach_prefs.reportWeeks).toBe(4);
  });

  it("deve essere un oggetto", async () => {
    await expect(rows("coach", "update profiles set coach_prefs = '[1]' where id = $1", [ids.coach])).rejects.toThrow();
  });
});

describe("regole del riepilogo", () => {
  it("contano solo le variazioni scelte e la soglia del peso", async () => {
    await db.exec(`insert into daily_entries (athlete_id, day, moment, "values") values
      ('${ids.anna}', current_date - 20, 'morning', '{"weight":{"v":80}}'),
      ('${ids.anna}', current_date - 2, 'morning', '{"weight":{"v":81.5}}');
      update profiles set coach_prefs = '{}' where id = '${ids.coach}';`);
    const who = async () => (await db.query(`select digest_athletes('${ids.coach}', current_date - 7) as n`)).rows[0].n;
    expect(await who()).toBe(1);
    await db.exec(`update profiles set coach_prefs = '{"digestRules":{"weightKg":2}}' where id = '${ids.coach}'`);
    expect(await who()).toBe(0);
    await db.exec(`update profiles set coach_prefs = '{"digestRules":{"weightKg":1.5}}' where id = '${ids.coach}'`);
    expect(await who()).toBe(1);
    await db.exec(`update profiles set coach_prefs = '{"digestRules":{"weight":false}}' where id = '${ids.coach}'`);
    expect(await who()).toBe(0);
  });
});
