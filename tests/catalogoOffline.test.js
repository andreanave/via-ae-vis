// Catalogo offline (Nave 10/12): il telefono scarica il catalogo a pagine e poi solo le voci cambiate.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000060a",
  master: "00000000-0000-0000-0000-0000000006ff",
};
let db;

const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${key}@test.local', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) {
    await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  }
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set is_master = true where id = '${ids.master}';`);
});

// Come fa il telefono: pagine da 1000 finché non torna vuota; il cursore è l'ultima riga vista.
const pull = async (key, cursor = { since: null, after: null }) => {
  const out = [];
  let { since, after } = cursor;
  for (;;) {
    const page = await rows(key, "select *, updated_at::text ts from catalog_changes($1::timestamptz, $2, 1000)", [since, after]);
    if (!page.length) break;
    out.push(...page);
    ({ ts: since, id: after } = page[page.length - 1]);
  }
  return { rows: out, cursor: { since, after } };
};

describe("catalogo offline: catalog_changes", () => {
  let cursor;
  it("l'atleta scarica tutto il catalogo a pagine, con i valori della versione corrente", async () => {
    const [{ n }] = await rows("athlete", "select count(*)::int n from foods");
    const all = await pull("athlete");
    expect(n).toBeGreaterThan(1000);
    expect(all.rows).toHaveLength(n);
    const farro = all.rows.find(r => r.name === "Farro perlato, crudo");
    expect(farro).toMatchObject({ source: "crea", state: "raw" });
    expect(Number(farro.kcal)).toBe(353);
    expect(farro.search_text).toMatch(/farro perlato/);
    cursor = all.cursor;
    expect((await pull("athlete", cursor)).rows).toEqual([]);
  });

  it("dopo un accorpamento e una nuova versione tornano solo le voci cambiate", async () => {
    const [a, b] = await rows("master", "select id from foods where source = 'crea' and merged_into is null order by source_ref limit 2");
    await rows("master", "select merge_food($1, $2)", [a.id, b.id]);
    await rows("master", "select add_food_version($1, $2)", [b.id, JSON.stringify({ kcal: 999, protein_g: 1, carbs_g: 1, fat_g: 1, provenance: "manual" })]);
    const changed = (await pull("athlete", cursor)).rows;
    expect(changed.map(r => r.id).sort()).toEqual([a.id, b.id].sort());
    expect(changed.find(r => r.id === a.id).merged_into).toBe(b.id);
    expect(Number(changed.find(r => r.id === b.id).kcal)).toBe(999);
  });

  it("anon non può chiamarla", async () => {
    await db.exec("set role anon;");
    await expect(db.query("select * from catalog_changes(null, null, 10)")).rejects.toThrow();
    await db.exec("reset role;");
  });
});
