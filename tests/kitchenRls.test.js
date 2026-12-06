// Assistente cucina: rese, meal prep e lista della spesa. Scrive solo l'atleta, leggono nutrizionista e master.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-0000000000a1",
  coach: "00000000-0000-0000-0000-0000000000c1", // solo allenamento
  nutri: "00000000-0000-0000-0000-0000000000e1", // alimentazione
  other: "00000000-0000-0000-0000-0000000000f1",
  athlete2: "00000000-0000-0000-0000-0000000000a2",
  master: "00000000-0000-0000-0000-0000000000ff",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);

const INSERT = {
  food_yields: `insert into food_yields (athlete_id, food_key, method, factor) values ($1, 'riso basmati', 'bollito', 2.6) returning athlete_id`,
  meal_preps: `insert into meal_preps (athlete_id, start_day, days, items) values ($1, current_date, 3, '[]') returning id`,
  shopping_lists: `insert into shopping_lists (athlete_id, start_day, days, items) values ($1, current_date, 7, '[]') returning id`,
  cooking_logs: `insert into cooking_logs (athlete_id, food_name, raw_g, cooked_g, portions, notes) values ($1, 'Riso basmati', 320, 840, 4, 'pentola grande') returning id`,
};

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
      ('${ids.athlete}', '${ids.nutri}', array['nutrition','checkin']);`);
});

describe.each(Object.keys(INSERT))("%s", table => {
  it("l'atleta scrive solo per sé; i professionisti e gli altri atleti no", async () => {
    expect(await rows("athlete", INSERT[table], [ids.athlete])).toHaveLength(1);
    await expect(rows("athlete2", INSERT[table], [ids.athlete])).rejects.toThrow();
    await expect(rows("nutri", INSERT[table], [ids.athlete])).rejects.toThrow();
    await expect(rows("coach", INSERT[table], [ids.athlete])).rejects.toThrow();
  });

  it("leggono l'atleta, chi segue l'alimentazione e il master; il coach senza modulo e gli altri no", async () => {
    expect(await rows("athlete", `select 1 from ${table}`)).toHaveLength(1);
    expect(await rows("nutri", `select 1 from ${table}`)).toHaveLength(1);
    expect(await rows("master", `select 1 from ${table}`)).toHaveLength(1);
    expect(await rows("coach", `select 1 from ${table}`)).toHaveLength(0);
    expect(await rows("other", `select 1 from ${table}`)).toHaveLength(0);
    expect(await rows("athlete2", `select 1 from ${table}`)).toHaveLength(0);
  });

  it("il nutrizionista non modifica né cancella; l'atleta non sposta la riga su un altro profilo", async () => {
    await rows("nutri", `update ${table} set updated_at = now() - interval '1 day'`);
    await rows("nutri", `delete from ${table}`);
    expect(await rows("athlete", `select 1 from ${table}`)).toHaveLength(1);
    await expect(rows("athlete", `update ${table} set athlete_id = $1`, [ids.athlete2])).rejects.toThrow();
  });

  it("l'atleta cancella la propria riga", async () => {
    await rows("athlete", `delete from ${table}`);
    expect(await rows("athlete", `select 1 from ${table}`)).toHaveLength(0);
  });
});

describe("controlli sui valori", () => {
  it("rifiuta rese assurde e metodi sconosciuti", async () => {
    await expect(rows("athlete", `insert into food_yields (athlete_id, food_key, method, factor) values ($1, 'riso', 'bollito', 9)`, [ids.athlete])).rejects.toThrow();
    await expect(rows("athlete", `insert into food_yields (athlete_id, food_key, method, factor) values ($1, 'riso', 'microonde', 2)`, [ids.athlete])).rejects.toThrow();
  });
  it("il diario delle cotture vuole pesi positivi e porzioni sensate", async () => {
    await expect(rows("athlete", `insert into cooking_logs (athlete_id, food_name, raw_g, cooked_g) values ($1, 'Riso', 0, 200)`, [ids.athlete])).rejects.toThrow();
    await expect(rows("athlete", `insert into cooking_logs (athlete_id, food_name, raw_g, cooked_g, portions) values ($1, 'Riso', 100, 250, 0)`, [ids.athlete])).rejects.toThrow();
    await expect(rows("athlete", `insert into cooking_logs (athlete_id, food_name, raw_g, cooked_g) values ($1, '', 100, 250)`, [ids.athlete])).rejects.toThrow();
  });
  it("porzioni prese: le segna l'atleta, mai più di quelle fatte; il nutrizionista no", async () => {
    const [{ id }] = await rows("athlete", `insert into cooking_logs (athlete_id, food_name, raw_g, cooked_g, portions) values ($1, 'Pasta', 300, 700, 3) returning id`, [ids.athlete]);
    expect(await rows("athlete", `update cooking_logs set portions_taken = 2 where id = $1 returning portions_taken`, [id])).toEqual([{ portions_taken: 2 }]);
    await expect(rows("athlete", `update cooking_logs set portions_taken = 4 where id = $1`, [id])).rejects.toThrow();
    expect(await rows("nutri", `update cooking_logs set portions_taken = 0 where id = $1 returning id`, [id])).toHaveLength(0);
  });
  it("due prelievi distinti dalla stessa cottura contano entrambi; lo stesso tocco ripetuto conta una volta (revisione 6/12)", async () => {
    const [{ id }] = await rows("athlete", `insert into cooking_logs (athlete_id, food_name, raw_g, cooked_g, portions) values ($1, 'Riso', 300, 780, 3) returning id`, [ids.athlete]);
    const op1 = "11111111-1111-1111-1111-111111111111", op2 = "22222222-2222-2222-2222-222222222222";
    await rows("athlete", "select cooking_take($1, 1, $2)", [id, op1]); // telefono
    await rows("athlete", "select cooking_take($1, 1, $2)", [id, op2]); // computer, stessa lettura di partenza
    expect(await rows("athlete", "select cooking_take($1, 1, $2) n", [id, op2])).toEqual([{ n: 2 }]); // ripetuto
    expect(await rows("athlete", "select portions - portions_taken r from cooking_logs where id = $1", [id])).toEqual([{ r: 1 }]);
    // Mai oltre le porzioni fatte, mai sotto zero; il nutrizionista e gli estranei no.
    await rows("athlete", "select cooking_take($1, 1, gen_random_uuid())", [id]);
    expect(await rows("athlete", "select cooking_take($1, 1, gen_random_uuid()) n", [id])).toEqual([{ n: 3 }]);
    await expect(rows("nutri", "select cooking_take($1, -1, gen_random_uuid())", [id])).rejects.toThrow();
    await expect(rows("athlete2", "select cooking_take($1, -1, gen_random_uuid())", [id])).rejects.toThrow();
    await expect(rows("athlete", "select * from cooking_take_ops")).rejects.toThrow();
  });
  it("una cottura da una porzione: il primo tocco la finisce, annulla la ripristina", async () => {
    const [{ id }] = await rows("athlete", `insert into cooking_logs (athlete_id, food_name, raw_g, cooked_g, portions) values ($1, 'Pollo', 200, 150, 1) returning id`, [ids.athlete]);
    expect(await rows("athlete", "select cooking_take($1, 1, gen_random_uuid()) n", [id])).toEqual([{ n: 1 }]);
    expect(await rows("athlete", "select cooking_take($1, -1, gen_random_uuid()) n", [id])).toEqual([{ n: 0 }]);
  });
});
