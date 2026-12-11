// Nave 11/12: l'atleta corregge i giorni di allenamento della sua scheda attiva, e solo quelli.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  other: "00000000-0000-0000-0000-00000000000f",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${key}@test.local', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
let programId, draftId;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id = '${ids.coach}';
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['training']);`);
  const [p] = await rows("coach", `insert into programs (athlete_id, professional_id, name, training_weekdays) values ('${ids.athlete}', '${ids.coach}', 'Blocco', array[1,3,5]) returning id`);
  programId = p.id;
  await rows("coach", "select activate_program($1)", [programId]);
  const [d] = await rows("coach", `insert into programs (athlete_id, professional_id, name) values ('${ids.athlete}', '${ids.coach}', 'Bozza') returning id`);
  draftId = d.id;
});

describe("giorni di allenamento scelti dall'atleta", () => {
  it("l'atleta non può scrivere la scheda direttamente", async () => {
    const r = await rows("athlete", "update programs set training_weekdays = array[2] where id = $1 returning id", [programId]);
    expect(r).toHaveLength(0);
  });

  it("l'atleta corregge i giorni della sua scheda attiva (ordinati, senza doppioni)", async () => {
    await rows("athlete", "select set_my_training_weekdays($1, $2)", [programId, [6, 2, 4, 2]]);
    const [p] = await rows("coach", "select training_weekdays, name from programs where id = $1", [programId]);
    expect(p).toEqual({ training_weekdays: [2, 4, 6], name: "Blocco" });
  });

  it("niente giorni vuoti o fuori settimana", async () => {
    await expect(rows("athlete", "select set_my_training_weekdays($1, $2)", [programId, []])).rejects.toThrow();
    await expect(rows("athlete", "select set_my_training_weekdays($1, $2)", [programId, [7]])).rejects.toThrow();
  });

  it("non vale per la bozza del coach né per un altro utente", async () => {
    await expect(rows("athlete", "select set_my_training_weekdays($1, $2)", [draftId, [1]])).rejects.toThrow();
    await expect(rows("other", "select set_my_training_weekdays($1, $2)", [programId, [1]])).rejects.toThrow();
    await expect(rows("coach", "select set_my_training_weekdays($1, $2)", [programId, [1]])).rejects.toThrow();
    const [p] = await rows("coach", "select training_weekdays from programs where id = $1", [programId]);
    expect(p.training_weekdays).toEqual([2, 4, 6]);
  });
});
