// Gestionale del master (22/12): attività, inviti per conto dei coach, sospensione, registro, avvisi, quote.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  master: "00000000-0000-0000-0000-0000000000aa",
  athlete: "00000000-0000-0000-0000-00000000000a",
  second: "00000000-0000-0000-0000-00000000000b",
  coach: "00000000-0000-0000-0000-00000000000c",
  other: "00000000-0000-0000-0000-00000000000f",
};
let db, link, studio;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false), set_config('request.jwt.claim.email', '${key}@test.local', false);`);
  try { return await fn(); } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);"); }
};
const rows = async (key, sql) => as(key, async () => (await db.query(sql)).rows);
const admin = async sql => (await db.query(sql)).rows;
const one = async (key, sql) => Object.values((await rows(key, sql))[0])[0];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data, last_sign_in_at) values ($1, $2, $3, now() - interval '20 days')", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.other}', '${ids.master}');
    update profiles set is_master = true where id = '${ids.master}';`);
  [{ id: link }] = await admin(`insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['training','nutrition']) returning id`);
  [{ id: studio }] = await admin(`insert into studios (name, created_by) values ('Studio', '${ids.master}') returning id`);
  await db.exec(`insert into studio_members values ('${studio}', '${ids.coach}', 'owner');
    insert into auth.sessions (user_id, updated_at) values ('${ids.athlete}', now());
    insert into daily_entries (athlete_id, day, moment) values ('${ids.athlete}', current_date, 'morning'), ('${ids.athlete}', current_date, 'evening'), ('${ids.athlete}', current_date - 3, 'morning');`);
});

describe("gestionale del master", () => {
  it("ogni funzione risponde solo al master", async () => {
    for (const who of ["athlete", "coach"]) {
      for (const f of ["master_activity()", "master_usage()", "master_notices()", `master_view_as('${ids.athlete}')`, `master_suspend('${ids.second}', true)`,
        `master_sign_out('${ids.second}')`, "master_notice('a', 'b', 'all')", `master_invite('athlete', 'x@y.it', 'X', '${ids.coach}')`]) {
        await expect(rows(who, `select * from ${f}`), `${who} ${f}`).rejects.toThrow(/forbidden/);
      }
      expect(await rows(who, "select * from master_log")).toHaveLength(0);
      expect(await rows(who, "select * from platform_notices")).toHaveLength(0);
      await expect(rows(who, `select master_log_add('x', null, 'x')`)).rejects.toThrow(/permission denied/);
      await expect(rows(who, `update profiles set suspended_at = null where id = '${ids[who]}'`)).rejects.toThrow(/permission denied/);
    }
  });

  it("l'attività viene dalle sessioni aperte, non dall'ultimo accesso con password", async () => {
    const list = await rows("master", "select *, last_seen > now() - interval '1 hour' as fresh from master_activity()");
    expect(list.find(a => a.user_id === ids.athlete)).toMatchObject({ fresh: true, active_days_14: 2 });
    expect(list.find(a => a.user_id === ids.second)).toMatchObject({ fresh: false, active_days_14: 0, last_checkin: null });
    expect(Object.keys(list[0]).some(k => /value|weight|body/.test(k))).toBe(false);
  });

  it("invita un atleta per conto di un coach: il rapporto nasce con il coach e nel suo studio", async () => {
    const token = await one("master", `select master_invite('athlete', ' Second@Test.local ', 'Secondo', '${ids.coach}', array['nutrition'])`);
    // Stesso invito due volte: stesso link, nessun doppione.
    expect(await one("master", `select master_invite('athlete', 'second@test.local', 'Secondo', '${ids.coach}', array['nutrition','checkin'])`)).toBe(token);
    expect(await admin("select 1 from invites where email = 'second@test.local'")).toHaveLength(1);
    expect(await rows("coach", `select email from invites where token = '${token}'`)).toHaveLength(1);
    await rows("second", `select accept_invite('${token}', true, true, 'v1')`);
    expect((await admin(`select professional_id, studio_id, modules from care_links where athlete_id = '${ids.second}'`))[0])
      .toEqual({ professional_id: ids.coach, studio_id: studio, modules: ["nutrition", "checkin"] });
    await expect(rows("master", `select master_invite('athlete', 'second@test.local', '', '${ids.coach}')`)).rejects.toThrow(/already_linked/);
    await expect(rows("master", `select master_invite('athlete', 'z@test.local', '', '${ids.athlete}')`)).rejects.toThrow(/not_professional/);
    await expect(rows("master", `select master_invite('athlete', 'nonvalida', '', '${ids.coach}')`)).rejects.toThrow(/invalid_email/);
    await expect(rows("master", `select master_invite('professional', 'other@test.local', '')`)).rejects.toThrow(/already_professional/);
  });

  it("un coach invitato dentro uno studio ci entra accettando", async () => {
    const id = "00000000-0000-0000-0000-0000000000d1";
    ids.newcoach = id;
    await admin(`insert into auth.users (id, email) values ('${id}', 'newcoach@test.local')`);
    const token = await one("master", `select master_invite('professional', 'newcoach@test.local', 'Nuovo', null, null, '${studio}', true)`);
    await rows("newcoach", `select accept_invite('${token}', true, true, 'v1')`);
    expect(await admin(`select role from studio_members where profile_id = '${id}'`)).toEqual([{ role: "member" }]);
    expect(await admin(`select role from profiles where id = '${id}'`)).toEqual([{ role: "professional" }]);
    // Con l'invito nasce anche l'atleta di prova: lo vede solo lui, ha qualche settimana di dati e si può togliere.
    const [demo] = await rows("newcoach", "select p.id, p.full_name from profiles p where p.is_demo");
    expect(demo.full_name).toBe("Atleta di prova");
    expect((await rows("newcoach", `select count(*)::int n from daily_entries where athlete_id = '${demo.id}'`))[0].n).toBeGreaterThan(30);
    expect((await rows("newcoach", `select count(*)::int n from workout_logs where athlete_id = '${demo.id}'`))[0].n).toBeGreaterThan(5);
    expect(await rows("coach", "select 1 from profiles where is_demo")).toHaveLength(0);
    expect(await rows("newcoach", "select demo_athlete_create() d")).toEqual([{ d: demo.id }]);
    await expect(rows("coach", `select demo_athlete_remove('${demo.id}')`)).rejects.toThrow(/forbidden/);
    await expect(rows("master", `select demo_athlete_remove('${ids.athlete}')`)).rejects.toThrow(/not_demo/);
    await rows("newcoach", `select demo_athlete_remove('${demo.id}')`);
    expect(await admin(`select 1 from auth.users where id = '${demo.id}'`)).toHaveLength(0);
    await expect(rows("athlete", "select demo_athlete_create()")).rejects.toThrow(/not_professional/);
  });

  it("sospende e riattiva senza cancellare dati, chiudendo le sessioni e fermando gli avvisi", async () => {
    await rows("master", `select master_suspend('${ids.athlete}', true, 'prova')`);
    expect(await admin(`select 1 from auth.sessions where user_id = '${ids.athlete}'`)).toHaveLength(0);
    expect((await admin(`select banned_until > now() + interval '10 years' b from auth.users where id = '${ids.athlete}'`))[0].b).toBe(true);
    await admin(`insert into notifications (recipient_id, kind, title) values ('${ids.athlete}', 'reminder', 'x')`);
    expect((await admin(`select pushed_at is not null p from notifications where recipient_id = '${ids.athlete}' and title = 'x'`))[0].p).toBe(true);
    expect(await admin(`select 1 from daily_entries where athlete_id = '${ids.athlete}'`)).toHaveLength(3);
    await rows("master", `select master_suspend('${ids.athlete}', false)`);
    expect(await admin(`select u.banned_until, p.suspended_at from auth.users u join profiles p using (id) where id = '${ids.athlete}'`)).toEqual([{ banned_until: null, suspended_at: null }]);
    await expect(rows("master", `select master_suspend('${ids.master}', true)`)).rejects.toThrow(/master_locked/);
    await expect(rows("master", `select master_sign_out('${ids.master}')`)).rejects.toThrow(/master_locked/);
  });

  it("il registro tiene le operazioni del master e non quelle degli altri", async () => {
    const before = (await admin("select count(*)::int n from master_log"))[0].n;
    await rows("coach", `update care_links set modules = array['training'] where id = '${link}'`);
    await rows("athlete", `update profiles set full_name = 'Atleta' where id = '${ids.athlete}'`);
    expect((await admin("select count(*)::int n from master_log"))[0].n).toBe(before);
    await rows("master", `update care_links set modules = array['training','checkin'] where id = '${link}'`);
    await rows("master", `select master_view_as('${ids.athlete}')`);
    await rows("master", `update profiles set full_name = 'Atleta Uno' where id = '${ids.athlete}'`);
    await rows("master", `delete from studios where id = '${studio}'`);
    const log = await rows("master", "select action, target_name, detail from master_log order by id");
    expect(log.slice(before).map(l => l.action)).toEqual(["modules", "view_as", "rename", "studio_remove"]);
    expect(log.map(l => l.action)).toEqual(expect.arrayContaining(["invite", "suspend", "unsuspend"]));
    expect(log.find(l => l.action === "suspend").detail).toEqual({ reason: "prova" });
    await expect(rows("master", "delete from master_log")).rejects.toThrow(/permission denied/);
  });

  it("l'avviso arriva a chi deve e conta le letture", async () => {
    const n = await one("master", "select master_notice('Manutenzione', 'Domani alle 22', 'athlete')");
    expect(n).toBe(2);
    await rows("athlete", "update notifications set read_at = now() where kind = 'notice'");
    expect((await rows("master", "select title, recipients, reads from master_notices()"))[0]).toEqual({ title: "Manutenzione", recipients: 2, reads: 1 });
    expect(await rows("coach", "select 1 from notifications where kind = 'notice'")).toHaveLength(0);
  });
});

describe("quote degli atleti", () => {
  const add = (who, extra = "") => rows(who, `insert into athlete_fees (care_link_id, title, amount_cents, due_on, every_months${extra ? ", note" : ""})
    values ('${link}', 'Mensile', 8000, '2027-01-31', 1${extra ? `, '${extra}'` : ""}) returning id`);
  it("le vedono e le scrivono solo il master e il coach dell'atleta", async () => {
    const [{ id }] = await add("coach");
    expect(await rows("master", "select id from athlete_fees")).toEqual([{ id }]);
    for (const who of ["athlete", "other", "second"]) {
      expect(await rows(who, "select id from athlete_fees")).toHaveLength(0);
      await expect(add(who)).rejects.toThrow(/row-level security/);
      await expect(rows(who, `select fee_set_paid('${id}', '2027-01-30')`)).rejects.toThrow(/forbidden/);
    }
    await expect(rows("coach", `update athlete_fees set paid_on = '2027-01-01' where id = '${id}'`)).rejects.toThrow(/permission denied/);
  });

  it("pagata: nasce la prossima, una sola volta, e il 31 torna al 31", async () => {
    const [{ id }] = await admin("select id from athlete_fees");
    const feb = await one("coach", `select fee_set_paid('${id}', '2027-01-30')`);
    expect(await one("coach", `select fee_set_paid('${id}', '2027-01-29')`)).toBeNull();
    const mar = await one("master", `select fee_set_paid('${feb}', '2027-02-27')`);
    expect((await admin("select due_on::text d, paid_on::text p from athlete_fees order by due_on"))).toEqual([
      { d: "2027-01-31", p: "2027-01-29" }, { d: "2027-02-28", p: "2027-02-27" }, { d: "2027-03-31", p: null }]);
    // Tornando indietro sparisce la prossima non pagata.
    await rows("coach", `select fee_set_paid('${feb}', null)`);
    expect(await admin(`select 1 from athlete_fees where id = '${mar}'`)).toHaveLength(0);
  });

  it("avvisa il coach una volta prima e una volta dopo la scadenza", async () => {
    const run = async d => (await admin(`select quote_promemoria('${d}') n`))[0].n;
    expect(await run("2027-02-20")).toBe(0);
    expect(await run("2027-02-26")).toBe(1);
    expect(await run("2027-02-27")).toBe(0);
    expect(await run("2027-03-01")).toBe(1);
    expect(await run("2027-03-02")).toBe(0);
    expect((await admin(`select body from notifications where recipient_id = '${ids.coach}' and link = '/quote' order by created_at, body desc`)).map(n => n.body))
      .toEqual(expect.arrayContaining(["Una quota scade nei prossimi giorni.", "Una quota è scaduta."]));
  });

  it("cambiando coach le quote da pagare seguono l'atleta, quelle pagate restano", async () => {
    await rows("master", `select master_move_link('${link}', '${ids.other}')`);
    expect(await rows("other", "select paid_on from athlete_fees")).toEqual([{ paid_on: null }]);
    expect(await rows("coach", "select 1 from athlete_fees")).toHaveLength(0);
    expect(await rows("master", "select 1 from athlete_fees")).toHaveLength(2);
  });
});
