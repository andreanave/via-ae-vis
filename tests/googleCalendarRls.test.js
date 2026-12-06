// Google Calendar collegato: permesso legato all'utente, token mai leggibile, coda alle modifiche, eventi senza nomi.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  stranger: "00000000-0000-0000-0000-00000000000b",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const service = async (sql, params) => {
  await db.exec("set role service_role; select set_config('request.jwt.claim.sub', '', false);");
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const fails = async (key, sql) => {
  let error = null;
  try { await rows(key, sql); } catch (e) { error = e; }
  expect(error).not.toBeNull();
};
const connect = async key => {
  const [{ google_oauth_state: s }] = await rows(key, "select google_oauth_state()");
  const [{ u }] = await service("select google_oauth_consume($1) u", [s]);
  expect(u).toBe(ids[key]);
  expect((await service("select google_oauth_consume($1) u", [s]))[0].u).toBeNull(); // usa e getta
  await service("select google_account_save($1, $2, $3)", [u, `segreto-${key}`, `cal-${key}`]);
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id = '${ids.coach}';
    insert into care_links (athlete_id, professional_id) values ('${ids.athlete}', '${ids.coach}');`);
});

describe("Google Calendar", () => {
  it("collega, non mostra il token, si scollega solo da sé", async () => {
    await connect("coach");
    await connect("athlete");
    expect(await rows("coach", "select linked_at is not null l from google_accounts")).toEqual([{ l: true }]);
    await fails("coach", "select refresh_token from google_accounts");
    await fails("coach", "select * from google_sync_due()");
    await fails("coach", "select google_oauth_consume('x')");
    await fails("coach", `select google_account_save('${ids.coach}', 'x', 'y')`);
    await rows("stranger", "delete from google_accounts");
    expect((await db.query("select count(*)::int n from google_accounts")).rows[0].n).toBe(2);
  });

  it("le modifiche all'agenda mettono in coda coach e atleta; gli eventi hanno solo titolo e orari", async () => {
    await db.exec("delete from google_sync_queue");
    await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, notes, repeat) values
      ('${ids.athlete}', 'Check settimanale', now() + interval '1 day', true, 'nota riservata', 'weekly'),
      (null, 'Solo per me', now() + interval '2 days', false, '', null)`);
    expect((await db.query("select count(*)::int n from google_sync_queue")).rows[0].n).toBe(2);
    expect((await service("select google_sync_pending() p"))[0].p).toBe(false); // aspetta qualche secondo
    await db.exec("update google_sync_queue set due_at = now()");
    const due = await service("select user_id, refresh_token, calendar_id, events from google_sync_due() order by user_id");
    const coach = due.find(d => d.user_id === ids.coach), athlete = due.find(d => d.user_id === ids.athlete);
    expect(coach.events.map(e => e.title).sort()).toEqual(["Check settimanale", "Solo per me"]);
    expect(athlete.events.map(e => e.title)).toEqual(["Check settimanale"]);
    expect(athlete.events[0].id).toMatch(/^[0-9a-f]{32}$/);
    expect(athlete.events[0].recurrence[0]).toBe("RRULE:FREQ=WEEKLY");
    expect(JSON.stringify(due)).not.toMatch(/nota riservata|athlete@/);
    expect(await service("select * from google_sync_due()")).toHaveLength(0);
    await service("select google_sync_result($1, null, null)", [ids.coach]);
    expect(await rows("coach", "select last_sync_at is not null s, last_error from google_accounts")).toEqual([{ s: true, last_error: null }]);
    // Permesso tolto da Google: il collegamento si chiude.
    await service("select google_sync_result($1, 'revocato', null)", [ids.athlete]);
    expect(await rows("athlete", "select user_id from google_accounts")).toHaveLength(0);
  });
});
