// Alternative condivise: le scrivono l'atleta e chi segue la sua alimentazione; le leggono loro e il master.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-0000000000a1",
  coach: "00000000-0000-0000-0000-0000000000c1",
  nutri: "00000000-0000-0000-0000-0000000000e1",
  athlete2: "00000000-0000-0000-0000-0000000000a2",
  master: "00000000-0000-0000-0000-0000000000ff",
};
const food = "00000000-0000-0000-0000-00000000f00d";
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const add = (key, plan) => rows(key, `insert into food_alternatives (athlete_id, plan_food, food_id) values ($1, $2, $3) returning id`, [ids.athlete, plan, food]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.nutri}');
    update profiles set is_master = true where id = '${ids.master}';
    insert into care_links (athlete_id, professional_id, modules) values
      ('${ids.athlete}', '${ids.coach}', array['training']),
      ('${ids.athlete}', '${ids.nutri}', array['nutrition']);
    insert into foods (id, kind, name, source) values ('${food}', 'generic', 'Farina di avena', 'manual');`);
});

describe("food_alternatives", () => {
  it("scrivono l'atleta e il nutrizionista; il coach senza alimentazione e gli altri atleti no", async () => {
    expect(await add("athlete", "Fiocchi d'avena")).toHaveLength(1);
    expect(await add("nutri", "Corn flakes")).toHaveLength(1);
    await expect(add("coach", "Riso")).rejects.toThrow();
    await expect(add("athlete2", "Riso")).rejects.toThrow();
  });
  it("leggono atleta, nutrizionista e master", async () => {
    expect(await rows("athlete", "select 1 from food_alternatives")).toHaveLength(2);
    expect(await rows("nutri", "select 1 from food_alternatives")).toHaveLength(2);
    expect(await rows("master", "select 1 from food_alternatives")).toHaveLength(2);
    expect(await rows("coach", "select 1 from food_alternatives")).toHaveLength(0);
    expect(await rows("athlete2", "select 1 from food_alternatives")).toHaveLength(0);
  });
  it("nessuno si spaccia per un altro autore", async () => {
    await expect(rows("athlete", `insert into food_alternatives (athlete_id, plan_food, food_id, created_by) values ($1, 'Pane', $2, $3)`, [ids.athlete, food, ids.nutri])).rejects.toThrow();
  });
});
