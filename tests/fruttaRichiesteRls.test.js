// Nave 23/12: frutta fuori elenco, l'atleta chiede e risponde solo il coach dell'alimentazione.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  mate: "00000000-0000-0000-0000-00000000000b",
  trainer: "00000000-0000-0000-0000-00000000000c",
  nutri: "00000000-0000-0000-0000-00000000000d",
  other: "00000000-0000-0000-0000-00000000000f",
  master: "00000000-0000-0000-0000-0000000000ff",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${key}@test.local', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const fails = async (key, sql, params) => { let err = null; try { await rows(key, sql, params); } catch (e) { err = e; } return err; };
const inbox = async key => (await db.query("select title, body, link from notifications where recipient_id = $1 order by created_at", [ids[key]])).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.trainer}', '${ids.nutri}', '${ids.other}');
    update profiles set is_master = true where id = '${ids.master}';
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.trainer}', array['training']);
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.nutri}', array['nutrition']);`);
}, 60000);

describe("frutta da aggiungere all'elenco", () => {
  it("l'atleta chiede per sé, una volta per frutto, e non si dà il via libera da solo", async () => {
    await rows("athlete", "insert into fruit_requests (name, grams) values ('Nespole', 280)");
    expect(await fails("athlete", "insert into fruit_requests (name, grams) values ('nespole', 100)")).not.toBeNull();
    expect(await fails("athlete", "insert into fruit_requests (name, grams, status) values ('Mango', 100, 'approved')")).not.toBeNull();
    expect(await fails("athlete", "insert into fruit_requests (athlete_id, name, grams) values ($1, 'Mango', 100)", [ids.mate])).not.toBeNull();
    await rows("athlete", "update fruit_requests set status = 'approved'");
    expect(await rows("athlete", "select name, status from fruit_requests")).toEqual([{ name: "Nespole", status: "pending" }]);
  });
  it("la vede il coach dell'alimentazione (e il master), non quello dell'allenamento né gli estranei", async () => {
    expect(await rows("nutri", "select name from fruit_requests")).toHaveLength(1);
    expect(await rows("master", "select name from fruit_requests")).toHaveLength(1);
    for (const who of ["trainer", "other", "mate"]) expect(await rows(who, "select name from fruit_requests")).toEqual([]);
  });
  it("l'avviso arriva solo al coach dell'alimentazione", async () => {
    expect(await inbox("nutri")).toEqual([{ title: "athlete chiede di aggiungere un frutto",
      body: "Nespole, circa 280 g. Non è tra la frutta consigliata: decidi tu.", link: `/atleti/${ids.athlete}?sezione=nutrizione` }]);
    expect(await inbox("trainer")).toEqual([]);
  });
  it("risponde solo lui, con i grammi, e l'atleta viene avvisato", async () => {
    for (const who of ["trainer", "other"]) await rows(who, "update fruit_requests set status = 'declined'");
    expect((await rows("nutri", "select status from fruit_requests"))[0].status).toBe("pending");
    expect(await fails("nutri", "update fruit_requests set status = 'approved', grams = null")).not.toBeNull();
    await rows("nutri", "update fruit_requests set status = 'approved', grams = 250");
    expect(await rows("athlete", "select status, grams, decided_by from fruit_requests")).toEqual([{ status: "approved", grams: 250, decided_by: ids.nutri }]);
    expect(await inbox("athlete")).toEqual([{ title: "Nespole: via libera del coach", body: "Ora è tra la tua frutta, una porzione è 250 g.", link: "/alimentazione" }]);
  });
  it("una richiesta si ritira solo finché è in attesa", async () => {
    await rows("athlete", "delete from fruit_requests where name = 'Nespole'");
    expect(await rows("athlete", "select name from fruit_requests")).toHaveLength(1);
    await rows("athlete", "insert into fruit_requests (name) values ('Mango')");
    await rows("nutri", "delete from fruit_requests");
    expect(await rows("athlete", "select name from fruit_requests")).toHaveLength(2);
    await rows("athlete", "delete from fruit_requests where name = 'Mango'");
    expect(await rows("athlete", "select name from fruit_requests")).toHaveLength(1);
  });
});
