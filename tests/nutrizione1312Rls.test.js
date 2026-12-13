// Nutrizione 13/12: intolleranze da elenco e piani archiviati eliminabili (il piano attivo no).
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-0000000000a1",
  nutri: "00000000-0000-0000-0000-0000000000e1",
  coach: "00000000-0000-0000-0000-0000000000c1",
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
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.nutri}');
    insert into care_links (athlete_id, professional_id, modules) values
      ('${ids.athlete}', '${ids.coach}', array['training','checkin']),
      ('${ids.athlete}', '${ids.nutri}', array['nutrition']);`);
});

describe("intolleranze", () => {
  it("il nutrizionista sceglie dall'elenco", async () => {
    await rows("nutri", "insert into athlete_diet_notes (athlete_id, updated_by, intolerances) values ($1, $2, '{glutine,nichel}')", [ids.athlete, ids.nutri]);
    await rows("nutri", "update athlete_diet_notes set intolerances = '{fruttosio}', updated_by = $2 where athlete_id = $1", [ids.athlete, ids.nutri]);
    expect((await rows("athlete", "select intolerances from athlete_diet_notes"))[0].intolerances).toEqual(["fruttosio"]);
  });
  it("niente voci fuori elenco, e l'atleta non le cambia", async () => {
    await expect(rows("nutri", "update athlete_diet_notes set intolerances = '{pomodoro}' where athlete_id = $1", [ids.athlete])).rejects.toThrow();
    expect(await rows("athlete", "update athlete_diet_notes set intolerances = '{}' where athlete_id = $1 returning athlete_id", [ids.athlete])).toEqual([]);
  });
});

describe("piani archiviati", () => {
  it("si eliminano archiviati e bozze, non il piano attivo", async () => {
    await db.exec(`insert into nutrition_plans (id, athlete_id, title, version, status, content, created_by) values
      ('00000000-0000-0000-0000-000000000101', '${ids.athlete}', 'Vecchio', 1, 'archived', '{}', '${ids.nutri}'),
      ('00000000-0000-0000-0000-000000000102', '${ids.athlete}', 'Attuale', 2, 'active', '{}', '${ids.nutri}')`);
    expect(await rows("coach", "delete from nutrition_plans where id = '00000000-0000-0000-0000-000000000101' returning id")).toEqual([]);
    expect(await rows("nutri", "delete from nutrition_plans where id = '00000000-0000-0000-0000-000000000102' returning id")).toEqual([]);
    expect(await rows("nutri", "delete from nutrition_plans where id = '00000000-0000-0000-0000-000000000101' returning id")).toHaveLength(1);
  });
});
