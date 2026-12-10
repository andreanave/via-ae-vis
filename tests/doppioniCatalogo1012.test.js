// Seconda pulizia dei doppioni Ciqual/CREA (Nave 10/12): la migrazione accorpa le voci giuste e non tocca le altre.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

let db;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
}, 120000);

const row = async (source, ref) => (await db.query(
  "select f.name, f.merged_into, t.source as into_source, t.source_ref as into_ref, t.aliases as into_aliases from foods f left join foods t on t.id = f.merged_into where f.source = $1 and f.source_ref = $2",
  [source, ref])).rows[0];

describe("doppioni del catalogo", () => {
  it("Riso integrale crudo (Ciqual) diventa un sinonimo di Riso, integrale (CREA)", async () => {
    const r = await row("ciqual", "9102");
    expect(r).toMatchObject({ into_source: "crea", into_ref: "000110" });
    expect(r.into_aliases).toContain("Riso integrale, crudo");
  });
  it("le varietà diverse restano separate", async () => {
    expect((await row("ciqual", "20030")).merged_into).toBeNull(); // Fagiolini ≠ fagiolini a corallo
    expect((await row("ciqual", "17270")).merged_into).toBeNull(); // Olio extravergine
  });
  it("le voci Ciqual con lo stesso nome si accorpano alla prima", async () => {
    expect(await row("ciqual", "6103")).toMatchObject({ into_source: "ciqual", into_ref: "6001" });
    expect((await row("ciqual", "6001")).merged_into).toBeNull();
  });
});
