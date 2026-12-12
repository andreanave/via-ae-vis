// Ricette 12/12: più pasti, raccolte del coach, proposta dell'atleta e approvazione del coach.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  nutri: "00000000-0000-0000-0000-0000000000e1",
  other: "00000000-0000-0000-0000-0000000000f1",
  athlete: "00000000-0000-0000-0000-0000000000a1",
  athlete2: "00000000-0000-0000-0000-0000000000a2",
  stranger: "00000000-0000-0000-0000-0000000000a9",
};
let db, coll, otherColl, mine;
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
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.nutri}', '${ids.other}');
    insert into care_links (athlete_id, professional_id, modules) values
      ('${ids.athlete}', '${ids.nutri}', array['nutrition']), ('${ids.athlete2}', '${ids.nutri}', array['nutrition']),
      ('${ids.stranger}', '${ids.other}', array['nutrition']);`);
});

describe("raccolte del coach", () => {
  it("il coach le crea; i suoi atleti le leggono, gli altri no", async () => {
    [{ id: coll }] = await rows("nutri", "insert into recipe_collections (name) values ('Pre-gara') returning id");
    [{ id: otherColl }] = await rows("other", "insert into recipe_collections (name) values ('Sue') returning id");
    await expect(rows("athlete", "insert into recipe_collections (name) values ('Mia')")).rejects.toThrow();
    expect(await rows("athlete", "select name from recipe_collections")).toEqual([{ name: "Pre-gara" }]);
    expect(await rows("stranger", "select name from recipe_collections")).toEqual([{ name: "Sue" }]);
    expect(await rows("athlete", `update recipe_collections set name = 'X' where id = '${coll}' returning id`)).toHaveLength(0);
  });
});

describe("ricette per più pasti e raccolte", () => {
  it("una ricetta va bene per colazione e spuntino; pasti strani rifiutati", async () => {
    const [r] = await rows("nutri", `insert into recipes (professional_id, title, cat, meals, collection_id) values ($1, 'Pancake', 'colazione', array['colazione','spuntino'], $2) returning meals`, [ids.nutri, coll]);
    expect(r.meals).toEqual(["colazione", "spuntino"]);
    await expect(rows("nutri", "insert into recipes (professional_id, title, cat, meals) values ($1, 'X', 'unico', array['merenda'])", [ids.nutri])).rejects.toThrow();
  });
  it("la raccolta deve essere del coach di quel ricettario", async () => {
    await expect(rows("nutri", "insert into recipes (professional_id, title, cat, collection_id) values ($1, 'Y', 'unico', $2)", [ids.nutri, otherColl])).rejects.toThrow(/recipe_collection_not_yours/);
  });
});

describe("proposta e approvazione", () => {
  it("l'atleta propone la sua ricetta: resta tra lui e il coach", async () => {
    [{ id: mine }] = await rows("athlete", "insert into recipes (professional_id, title, cat, proposed) values ($1, 'Carbonara fit', 'primo', true) returning id", [ids.nutri]);
    expect(await rows("athlete2", `select id from recipes where id = '${mine}'`)).toHaveLength(0);
    expect(await rows("nutri", `select proposed, shared from recipes where id = '${mine}'`)).toEqual([{ proposed: true, shared: false }]);
  });
  it("solo l'autore propone; un altro atleta non l'approva", async () => {
    const [{ id }] = await rows("nutri", "insert into recipes (professional_id, title, cat) values ($1, 'Del coach', 'primo') returning id", [ids.nutri]);
    expect(await rows("nutri", `select proposed from recipes where id = '${id}'`)).toEqual([{ proposed: false }]);
    await expect(rows("athlete", `update recipes set shared = true where id = '${mine}'`)).rejects.toThrow();
  });
  it("il coach approva: la vedono gli altri atleti dello studio e la proposta si chiude", async () => {
    await rows("nutri", `update recipes set shared = true where id = '${mine}'`);
    expect(await rows("nutri", `select proposed, shared from recipes where id = '${mine}'`)).toEqual([{ proposed: false, shared: true }]);
    expect(await rows("athlete2", `select title, author_name from recipes where id = '${mine}'`)).toEqual([{ title: "Carbonara fit", author_name: "athlete" }]);
    expect(await rows("stranger", `select id from recipes where id = '${mine}'`)).toHaveLength(0);
  });
});
