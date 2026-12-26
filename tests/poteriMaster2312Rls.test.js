// Poteri del master su persone e studi (23/12): controlli, verifica, registrazioni, due account, studi.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, beforeAll, describe, expect, it } from "vitest";

const uid = n => `00000000-0000-0000-0000-0000000000${n}`;
const ids = { master: uid("aa"), anna: uid("01"), bruno: uid("02"), doppia: uid("03"), nuovo: uid("04"), coachA: uid("c1"), coachB: uid("c2") };
let db, studioA, studioB, linkA, linkB;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false), set_config('request.jwt.claim.email', '${key}@test.local', false);`);
  try { return await fn(); } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);"); }
};
const rows = async (key, sql) => as(key, async () => (await db.query(sql)).rows);
const admin = async sql => (await db.query(sql)).rows;
const one = async (key, sql) => Object.values((await rows(key, sql))[0])[0];
const checks = async kind => (await rows("master", "select * from master_checks()")).filter(c => c.kind === kind);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
});

// Due studi separati, ognuno con il suo coach e il suo atleta.
beforeEach(async () => {
  await db.exec("begin; set local session_replication_role = replica; delete from master_log; delete from studios; delete from invites; commit;");
  await db.exec("truncate auth.users cascade; truncate auth.identities; truncate profiles cascade; truncate studios cascade; truncate invites cascade;");
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, encrypted_password, raw_user_meta_data, raw_app_meta_data, email_confirmed_at, created_at) values ($1, $2, $3, $4, '{}', now(), now() - interval '9 days')",
      [id, `${key}@test.local`, `hash-${key}`, JSON.stringify({ full_name: key })]);
    await db.query("insert into auth.identities (user_id, provider, identity_data) values ($1, 'email', $2)", [id, JSON.stringify({ email: `${key}@test.local` })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coachA}', '${ids.coachB}', '${ids.master}');
    update profiles set is_master = true where id = '${ids.master}';`);
  [{ id: studioA }] = await admin(`insert into studios (name, created_by) values ('Studio A', '${ids.master}') returning id`);
  [{ id: studioB }] = await admin(`insert into studios (name, created_by) values ('Studio B', '${ids.master}') returning id`);
  await db.exec(`insert into studio_members values ('${studioA}', '${ids.coachA}', 'owner'), ('${studioB}', '${ids.coachB}', 'owner');`);
  const link = async (a, c, s) => (await admin(`insert into care_links (athlete_id, professional_id, studio_id, modules) values ('${a}', '${c}', '${s}', array['training','checkin']) returning id`))[0].id;
  linkA = await link(ids.anna, ids.coachA, studioA);
  linkB = await link(ids.bruno, ids.coachB, studioB);
});

describe("poteri del master", () => {
  it("ogni funzione risponde solo al master", async () => {
    for (const who of ["anna", "coachA"]) {
      for (const f of ["master_checks()", `master_fix('push_dead', '${ids.bruno}')`, `master_person('${ids.bruno}')`, `master_close_access('session', '${ids.bruno}')`,
        `master_records('${ids.bruno}')`, `master_record_fix('weekly', '${ids.bruno}', 'reopen')`, `master_merge_access('${ids.anna}', '${ids.doppia}')`,
        `master_suspend_studio('${studioB}', true)`, `master_set_studio('${ids.coachA}', '${studioB}')`,
        `master_invite('professional', 'x@y.it', 'X', null, null, '${studioA}', false, true)`, `master_move_link('${linkA}', '${ids.coachB}')`]) {
        await expect(rows(who, `select * from ${f}`), `${who} ${f}`).rejects.toThrow(/forbidden/);
      }
    }
  });

  it("uno studio non vede niente dell'altro", async () => {
    await admin(`insert into daily_entries (athlete_id, day, moment) values ('${ids.anna}', current_date, 'morning'), ('${ids.bruno}', current_date, 'morning')`);
    expect((await rows("coachA", "select athlete_id from daily_entries")).map(r => r.athlete_id)).toEqual([ids.anna]);
    expect((await rows("coachA", "select athlete_id from care_links")).map(r => r.athlete_id)).toEqual([ids.anna]);
    expect((await rows("coachA", "select name from studios")).map(r => r.name)).toEqual(["Studio A"]);
    expect((await rows("coachA", "select id from profiles")).map(r => r.id).sort()).toEqual([ids.anna, ids.coachA].sort());
    expect((await rows("coachA", "select profile_id from studio_members")).map(r => r.profile_id)).toEqual([ids.coachA]);
  });

  it("senza anomalie l'elenco è vuoto", async () => {
    expect(await rows("master", "select * from master_checks()")).toEqual([]);
  });

  it("trova e sistema accessi e inviti", async () => {
    await db.exec(`update auth.users set email_confirmed_at = null where id = '${ids.nuovo}';
      update auth.users set banned_until = now() + interval '1 year' where id = '${ids.bruno}';
      insert into auth.users (id, email, email_confirmed_at) values ('${uid("77")}', 'orfano@test.local', now());
      delete from profiles where id = '${uid("77")}';
      insert into invites (email, invited_by, kind) values ('anna@test.local', '${ids.coachA}', 'athlete'), ('altro@test.local', '${ids.coachA}', 'athlete');`);
    expect(await checks("email_unconfirmed")).toMatchObject([{ person: ids.nuovo }]);
    expect(await checks("ban_mismatch")).toMatchObject([{ person: ids.bruno, info: { suspended: false } }]);
    expect(await checks("no_profile")).toMatchObject([{ ref: uid("77") }]);
    const [inv] = await checks("invite_done");
    expect(inv).toMatchObject({ person: ids.anna, info: { email: "anna@test.local" } });
    for (const [k, id] of [["email_unconfirmed", ids.nuovo], ["ban_mismatch", ids.bruno], ["no_profile", uid("77")], ["invite_done", inv.ref]]) await rows("master", `select master_fix('${k}', '${id}')`);
    expect(await rows("master", "select * from master_checks()")).toEqual([]);
    expect(await admin("select email from invites")).toEqual([{ email: "altro@test.local" }]);
    expect((await admin("select detail ->> 'kind' k from master_log where action = 'fix' order by id")).map(r => r.k)).toEqual(["email_unconfirmed", "ban_mismatch", "no_profile"]);
    await expect(rows("master", `select master_fix('altro', '${ids.anna}')`)).rejects.toThrow(/invalid_fix/);
  });

  it("trova studi e rapporti incoerenti e rimette lo studio giusto", async () => {
    await db.exec(`update care_links set studio_id = '${studioB}' where id = '${linkA}'; delete from studio_members where profile_id = '${ids.coachB}';
      update profiles set role = 'athlete' where id = '${ids.coachB}';`);
    const ls = await checks("link_studio");
    expect(ls.map(c => c.ref).sort()).toEqual([linkA, linkB].sort());
    expect(ls.find(c => c.ref === linkA).info).toEqual({ coach: "coachA", now: "Studio B", right: "Studio A" });
    expect(await checks("link_role")).toMatchObject([{ person: ids.coachB, info: { wrong: "coach" } }]);
    expect(await checks("no_owner")).toMatchObject([{ studio: studioB, info: { members: 0 } }]);
    await rows("master", `select master_fix('link_studio', '${linkA}')`);
    expect((await admin(`select studio_id from care_links where id = '${linkA}'`))[0].studio_id).toBe(studioA);
    // Una seconda volta non cambia e non scrive niente.
    await rows("master", `select master_fix('link_studio', '${linkA}')`);
    expect(await admin("select 1 from master_log where action = 'fix'")).toHaveLength(1);
  });

  it("verifica di una persona: sessioni, dispositivi e conteggi, senza valori né indirizzi IP", async () => {
    await db.exec(`insert into auth.sessions (user_id, user_agent) values ('${ids.anna}', 'iPhone'), ('${ids.anna}', 'Windows');
      insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, created_at) values ('${ids.anna}', 'https://x', '${"segreto".repeat(13).slice(0, 87)}', '${"segreto".repeat(4).slice(0, 22)}', 'iPhone', now() - interval '60 days');
      insert into daily_entries (athlete_id, day, moment, "values") values ('${ids.anna}', current_date, 'morning', '{"weight":{"v":61.7}}');`);
    const p = await one("master", `select master_person('${ids.anna}')`);
    expect(p).toMatchObject({ email: "anna@test.local", banned: false, must_change_password: false });
    expect(p.sessions).toHaveLength(2);
    expect(p.devices).toHaveLength(1);
    expect(p.counts.find(c => c.key === "daily").n).toBe(1);
    expect(JSON.stringify(p)).not.toMatch(/61\.7|segreto|hash-|"ip"/);
    await rows("master", `select master_close_access('session', '${p.sessions[0].id}')`);
    expect(await admin(`select 1 from auth.sessions where user_id = '${ids.anna}'`)).toHaveLength(1);
    expect(await checks("push_dead")).toMatchObject([{ person: ids.anna, info: { count: 1 } }]);
    await rows("master", `select master_fix('push_dead', '${ids.anna}')`);
    expect(await checks("push_dead")).toEqual([]);
  });

  it("sposta un giorno sbagliato senza coprirne un altro, riapre il settimanale, chiude una seduta", async () => {
    await db.exec(`insert into daily_entries (athlete_id, day, moment, "values") values ('${ids.anna}', current_date + 40, 'morning', '{"weight":{"v":60}}'), ('${ids.anna}', current_date, 'morning', '{"weight":{"v":61}}');
      insert into weekly_checkins (athlete_id, week_end, status, confirmed_at, notes) values ('${ids.anna}', current_date, 'confirmed', now(), 'nota');
      insert into workout_logs (id, athlete_id, session_name, performed_on, status, started_at) values ('${uid("d1")}', '${ids.anna}', 'Upper', current_date - 6, 'in_progress', now() - interval '6 days');
      insert into set_logs (id, workout_id, exercise_name, set_index, done_at) values ('${uid("d2")}', '${uid("d1")}', 'Panca', 0, now() - interval '6 days');`);
    expect(await checks("future")).toMatchObject([{ person: ids.anna, info: { count: 1 } }]);
    expect(await checks("workout_open")).toMatchObject([{ person: ids.anna, info: { count: 1 } }]);
    const list = await rows("master", `select * from master_records('${ids.anna}')`);
    expect(list).toHaveLength(4);
    expect(Object.keys(list[0])).toEqual(["kind", "id", "day", "label", "status", "updated_at"]);
    const future = list[0].id;
    await expect(rows("master", `select master_record_fix('daily', '${future}', 'move', current_date)`)).rejects.toThrow(/day_taken/);
    await expect(rows("master", `select master_record_fix('daily', '${future}', 'move', current_date + 9)`)).rejects.toThrow(/invalid_day/);
    await rows("master", `select master_record_fix('daily', '${future}', 'move', current_date - 1)`);
    expect(await admin(`select "values" -> 'weight' ->> 'v' v from daily_entries order by day`)).toEqual([{ v: "60" }, { v: "61" }]);
    await rows("master", `select master_record_fix('weekly', '${list.find(r => r.kind === "weekly").id}', 'reopen')`);
    expect((await admin("select status, notes, confirmed_at from weekly_checkins"))[0]).toEqual({ status: "draft", notes: "nota", confirmed_at: null });
    await rows("master", `select master_record_fix('workout', '${uid("d1")}', 'close')`);
    await rows("master", `select master_record_fix('workout', '${uid("d1")}', 'move', current_date - 5)`);
    expect((await admin(`select w.status, w.performed_on = current_date - 5 as moved, w.finished_at = s.done_at as same from workout_logs w join set_logs s on s.workout_id = w.id`))[0])
      .toEqual({ status: "done", moved: true, same: true });
    expect(await admin("select 1 from master_log where action = 'record'")).toHaveLength(4);
  });

  it("due account della stessa persona: l'accesso passa a quello con lo storico", async () => {
    await db.exec(`update profiles set full_name = 'Anna  Rossi' where id = '${ids.anna}'; update profiles set full_name = 'anna rossi' where id = '${ids.doppia}';
      update profiles set created_at = now() - interval '9 days' where id = '${ids.anna}';
      insert into daily_entries (athlete_id, day, moment) values ('${ids.anna}', current_date, 'morning'), ('${ids.doppia}', current_date, 'evening');
      insert into auth.sessions (user_id) values ('${ids.doppia}');
      insert into care_links (athlete_id, professional_id, modules) values ('${ids.doppia}', '${ids.coachA}', array['training']), ('${ids.doppia}', '${ids.coachB}', array['nutrition']);`);
    expect(await checks("duplicate")).toMatchObject([{ person: ids.doppia, ref: ids.anna }]);
    await expect(rows("master", `select master_merge_access('${ids.anna}', '${ids.coachA}')`)).rejects.toThrow(/different_role/);
    await expect(rows("master", `select master_merge_access('${ids.anna}', '${ids.master}')`)).rejects.toThrow(/master_locked/);
    expect(await one("master", `select master_merge_access('${ids.anna}', '${ids.doppia}')`)).toBe("doppia@test.local");
    expect((await admin(`select email, encrypted_password, banned_until from auth.users where id = '${ids.anna}'`))[0]).toEqual({ email: "doppia@test.local", encrypted_password: "hash-doppia", banned_until: null });
    expect((await admin(`select identity_data ->> 'email' e from auth.identities where user_id = '${ids.anna}'`))[0].e).toBe("doppia@test.local");
    const [dup] = await admin(`select u.email, u.banned_until > now() as banned, p.suspended_at is not null as suspended from auth.users u join profiles p on p.id = u.id where u.id = '${ids.doppia}'`);
    expect(dup).toEqual({ email: `chiuso-${ids.doppia}@esempio.invalid`, banned: true, suspended: true });
    // Lo storico di entrambi resta e i coach sono quelli dei due account.
    expect(await admin("select 1 from daily_entries")).toHaveLength(2);
    expect((await admin(`select professional_id from care_links where athlete_id = '${ids.anna}' and status = 'active' order by 1`)).map(r => r.professional_id)).toEqual([ids.coachA, ids.coachB]);
    expect(await admin(`select 1 from care_links where athlete_id = '${ids.doppia}' and status = 'active'`)).toHaveLength(0);
    expect(await admin("select 1 from auth.sessions")).toHaveLength(0);
    expect(await checks("duplicate")).toEqual([]);
  });

  it("coach doppio: atleti, studio e inviti passano all'account giusto", async () => {
    await db.exec(`update profiles set role = 'professional' where id = '${ids.nuovo}';
      insert into invites (email, invited_by, kind) values ('z@test.local', '${ids.coachB}', 'athlete');`);
    await rows("master", `select master_merge_access('${ids.nuovo}', '${ids.coachB}')`);
    expect((await admin(`select professional_id, studio_id from care_links where athlete_id = '${ids.bruno}' and status = 'active'`))).toEqual([{ professional_id: ids.nuovo, studio_id: studioB }]);
    expect(await admin(`select profile_id, role from studio_members where studio_id = '${studioB}'`)).toEqual([{ profile_id: ids.nuovo, role: "owner" }]);
    expect((await admin("select invited_by from invites"))[0].invited_by).toBe(ids.nuovo);
  });

  it("sospende uno studio e alla riattivazione tornano solo quelli fermati con lui", async () => {
    await db.exec(`insert into studio_members values ('${studioA}', '${ids.nuovo}', 'member'); update profiles set role = 'professional' where id = '${ids.nuovo}';`);
    await rows("master", `select master_suspend('${ids.nuovo}', true, 'altro motivo')`);
    expect(await one("master", `select master_suspend_studio('${studioA}', true, true, 'prova')`)).toBe(2);
    const state = async () => Object.fromEntries((await admin("select full_name, suspended_at is not null s from profiles")).map(r => [r.full_name, r.s]));
    expect(await state()).toMatchObject({ coachA: true, anna: true, nuovo: true, coachB: false, bruno: false, master: false });
    await expect(rows("master", `select master_invite('professional', 'n@test.local', '', null, null, '${studioA}')`)).rejects.toThrow(/studio_suspended/);
    // Il titolare può cambiare il nome, non la sospensione.
    await expect(rows("coachA", `update studios set suspended_at = null where id = '${studioA}'`)).rejects.toThrow(/forbidden/);
    expect(await one("master", `select master_suspend_studio('${studioA}', false)`)).toBe(2);
    expect(await state()).toMatchObject({ coachA: false, anna: false, nuovo: true });
    expect((await admin("select action from master_log where action like 'studio%' order by id")).map(r => r.action)).toEqual(["studio_suspend", "studio_unsuspend"]);
  });

  it("gli atleti continuano se si fermano solo i coach, e chi lavora anche altrove non si ferma", async () => {
    await db.exec(`insert into studio_members values ('${studioB}', '${ids.coachA}', 'member');`);
    expect(await checks("many_studios")).toMatchObject([{ person: ids.coachA, info: { studios: ["Studio A", "Studio B"] } }]);
    expect(await one("master", `select master_suspend_studio('${studioB}', true)`)).toBe(1);
    expect(await checks("coach_suspended")).toMatchObject([{ person: ids.coachB, info: { athletes: 1 } }]);
    expect((await admin(`select suspended_at from profiles where id = '${ids.bruno}'`))[0].suspended_at).toBe(null);
  });

  it("sposta un coach in un altro studio con i suoi atleti e gli inviti aperti", async () => {
    await db.exec(`insert into invites (email, invited_by, kind, studio_id) values ('z@test.local', '${ids.coachA}', 'athlete', '${studioA}');`);
    expect(await one("master", `select master_set_studio('${ids.coachA}', '${studioB}')`)).toBe(1);
    expect(await admin(`select studio_id, role from studio_members where profile_id = '${ids.coachA}'`)).toEqual([{ studio_id: studioB, role: "member" }]);
    expect((await admin(`select studio_id from care_links where id = '${linkA}'`))[0].studio_id).toBe(studioB);
    expect((await admin("select studio_id from invites"))[0].studio_id).toBe(studioB);
    await rows("master", `select master_set_studio('${ids.coachA}', '${studioB}', true)`);
    expect(await admin(`select profile_id from studio_members where studio_id = '${studioB}' and role = 'owner'`)).toEqual([{ profile_id: ids.coachA }]);
    // Un atleta passato a un coach di un altro studio prende il marchio nuovo.
    await rows("master", `select master_set_studio('${ids.coachA}', '${studioA}')`);
    const id = await one("master", `select master_move_link('${linkA}', '${ids.coachB}')`);
    expect((await admin(`select studio_id from care_links where id = '${id}'`))[0].studio_id).toBe(studioB);
  });

  it("gli atleti iscritti allo studio seguono il rapporto e non contano come coach", async () => {
    await db.exec(`insert into studio_members values ('${studioA}', '${ids.anna}', 'member'), ('${studioB}', '${ids.bruno}', 'member');`);
    expect(await rows("master", "select * from master_checks()")).toEqual([]);
    // Fermando solo i coach l'atleta iscritto continua.
    expect(await one("master", `select master_suspend_studio('${studioA}', true)`)).toBe(1);
    await rows("master", `select master_suspend_studio('${studioA}', false)`);
    await rows("master", `select master_move_link('${linkA}', '${ids.coachB}')`);
    const of = async who => (await admin(`select studio_id from studio_members where profile_id = '${who}'`)).map(r => r.studio_id);
    expect(await of(ids.anna)).toEqual([studioB]);
    expect((await rows("anna", "select studio_id from brand_for()"))[0].studio_id).toBe(studioB);
    await rows("master", `select master_set_studio('${ids.coachB}', '${studioA}')`);
    expect(await of(ids.bruno)).toEqual([studioA]);
    // Iscrizione rimasta indietro: la trova il controllo.
    await db.exec(`update studio_members set studio_id = '${studioB}' where profile_id = '${ids.bruno}'`);
    expect(await checks("old_studio")).toMatchObject([{ person: ids.bruno, studio: studioB, info: { now: "Studio B" } }]);
    await rows("master", `select master_fix('old_studio', '${ids.bruno}')`);
    expect(await of(ids.bruno)).toEqual([studioA]);
    await expect(rows("anna", `select athlete_studio_sync('${ids.bruno}')`)).rejects.toThrow(/permission denied/);
  });

  it("invita il titolare di uno studio nuovo; un coach non può nominare titolari", async () => {
    const [{ id: nuovo }] = await admin(`insert into studios (name, created_by) values ('Nuovo', '${ids.master}') returning id`);
    const token = await one("master", `select master_invite('professional', 'nuovo@test.local', 'Nuovo', null, null, '${nuovo}', false, true)`);
    expect(await checks("no_owner")).toEqual([]);
    await rows("nuovo", `select accept_invite('${token}', true, true, 'v1')`);
    expect(await admin(`select profile_id, role from studio_members where studio_id = '${nuovo}'`)).toEqual([{ profile_id: ids.nuovo, role: "owner" }]);
    await rows("coachA", `insert into invites (email, invited_by, kind, studio_id, studio_role) values ('k@test.local', '${ids.coachA}', 'athlete', '${studioA}', 'owner')`);
    expect((await admin("select studio_role from invites where email = 'k@test.local'"))[0].studio_role).toBe("member");
  });
});
