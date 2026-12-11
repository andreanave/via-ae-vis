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

  it("un errore temporaneo non perde il lavoro: si riprova, e una modifica nuova durante il giro resta in coda", async () => {
    await connect("athlete");
    await db.exec("delete from google_sync_queue; update google_accounts set fail_count = 0");
    await db.exec(`insert into google_sync_queue values ('${ids.coach}', now())`);
    let [d] = await service("select user_id, lease from google_sync_due()");
    expect(d.user_id).toBe(ids.coach);
    expect(await service("select * from google_sync_due()")).toHaveLength(0); // prestata, non ripresa subito
    await service("select google_sync_result($1, 'evento 503', null, $2)", [ids.coach, d.lease]);
    const q = (await db.query(`select due_at > now() + interval '50 seconds' and due_at < now() + interval '70 seconds' ok from google_sync_queue where user_id = '${ids.coach}'`)).rows;
    expect(q).toEqual([{ ok: true }]); // riprova fra un minuto
    expect((await db.query(`select fail_count from google_accounts where user_id = '${ids.coach}'`)).rows[0].fail_count).toBe(1);
    // Servizio di nuovo disponibile: riprende e la prossima rilettura di Google è fra 15 minuti.
    await db.exec("update google_sync_queue set due_at = now()");
    [d] = await service("select user_id, lease from google_sync_due()");
    await service("select google_sync_result($1, null, null, $2)", [ids.coach, d.lease]);
    expect((await db.query(`select due_at > now() + interval '14 minutes' and due_at < now() + interval '16 minutes' ok from google_sync_queue where user_id = '${ids.coach}'`)).rows).toEqual([{ ok: true }]);
    expect((await db.query(`select fail_count from google_accounts where user_id = '${ids.coach}'`)).rows[0].fail_count).toBe(0);
    // Modifica nell'agenda mentre il giro è in corso: a fine giro la riga resta, da rileggere subito.
    await db.exec(`update google_sync_queue set due_at = now() where user_id = '${ids.coach}'`);
    [d] = await service("select user_id, lease from google_sync_due()");
    await service(`select google_enqueue('${ids.coach}')`);
    await service("select google_sync_result($1, null, null, $2)", [ids.coach, d.lease]);
    expect((await db.query(`select due_at < now() + interval '1 minute' soon from google_sync_queue where user_id = '${ids.coach}'`)).rows).toEqual([{ soon: true }]);
  });

  it("spostamenti e annullamenti fatti dal coach su Google tornano in agenda, con un solo avviso all'atleta", async () => {
    await db.exec("delete from appointments; delete from notifications");
    const [a] = await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared)
      values ('${ids.athlete}', 'Check', date_trunc('hour', now()) + interval '2 days', true) returning id, starts_at`);
    const [s] = await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, repeat)
      values ('${ids.athlete}', 'Allenamento', date_trunc('hour', now()) + interval '3 days', true, 'weekly') returning id, starts_at`);
    await db.exec("delete from notifications");
    const later = new Date(Date.now() + 60_000).toISOString();
    const moved = new Date(new Date(a.starts_at).getTime() + 3600_000);
    const [{ n }] = await service("select google_apply($1, $2) n", [ids.coach, JSON.stringify([
      { action: "move", id: a.id, start: moved.toISOString(), end: new Date(moved.getTime() + 30 * 60_000).toISOString(), gupd: later },
      { action: "cancel_one", id: s.id, original_start: new Date(new Date(s.starts_at).getTime() + 7 * 86400_000).toISOString(), gupd: later },
    ])]);
    expect(n).toBe(2);
    const [row] = await rows("coach", `select starts_at from appointments where id = '${a.id}'`);
    expect(new Date(row.starts_at).getTime()).toBe(moved.getTime());
    expect((await rows("coach", `select status from appointments where series_id = '${s.id}'`))).toEqual([{ status: "cancelled" }]);
    const avvisi = await rows("athlete", "select title from notifications where recipient_id = auth.uid() and created_at <= now() order by title");
    expect(avvisi.map(x => x.title)).toEqual(["Appuntamento annullato", "Appuntamento spostato"]);
    // Ripetere lo stesso giro non cambia nulla e non manda altri avvisi.
    await service("select google_apply($1, $2)", [ids.coach, JSON.stringify([
      { action: "move", id: a.id, start: moved.toISOString(), end: new Date(moved.getTime() + 30 * 60_000).toISOString(), gupd: new Date(Date.now() + 120_000).toISOString() },
      { action: "cancel_one", id: s.id, original_start: new Date(new Date(s.starts_at).getTime() + 7 * 86400_000).toISOString(), gupd: later },
    ])]);
    expect(await rows("athlete", "select title from notifications where recipient_id = auth.uid() and created_at <= now()")).toHaveLength(2);
    // Modifica nell'app più recente di quella su Google: vince l'app. L'atleta non può cambiare dal suo Google.
    await service("select google_apply($1, $2)", [ids.coach, JSON.stringify([{ action: "cancel", id: a.id, gupd: "2020-01-01T00:00:00Z" }])]);
    await service("select google_apply($1, $2)", [ids.athlete, JSON.stringify([{ action: "cancel", id: a.id, gupd: later }])]);
    expect((await rows("coach", `select status from appointments where id = '${a.id}'`))[0].status).toBe("scheduled");
    await fails("coach", `select google_apply('${ids.coach}', '[]')`);
    // Gli eventi dicono quando sono cambiati e quali occorrenze sono già eccezioni.
    const [ev] = await service("select google_events($1) e", [ids.coach]);
    const serie = ev.e.find(e => e.title === "Allenamento");
    expect(serie.own).toBe(true);
    expect(serie.exc).toHaveLength(1);
    expect(serie.upd).toBeTruthy();
  });
});
