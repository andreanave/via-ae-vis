// Console del master: le letture d'insieme e le azioni di gestione sono solo del master e non mostrano segreti.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  master: "00000000-0000-0000-0000-0000000000aa",
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  other: "00000000-0000-0000-0000-00000000000f",
};
let db, link;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql) => as(key, async () => (await db.query(sql)).rows);
const fails = async (key, sql) => {
  let error = null;
  try { await rows(key, sql); } catch (e) { error = e; }
  expect(error?.message).toMatch(/forbidden/);
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data, last_sign_in_at) values ($1, $2, $3, now())", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.other}', '${ids.master}');
    update profiles set is_master = true where id = '${ids.master}';`);
  [{ id: link }] = (await db.query(`insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['training','nutrition']) returning id`)).rows;
  await rows("athlete", "select connection_token('calendar')");
  await rows("athlete", `select push_subscribe('https://fcm.googleapis.com/fcm/send/abc', '${"B".repeat(87)}', '${"a".repeat(22)}', 'iPhone')`);
});

describe("console del master", () => {
  it("il nome vecchio dell'account master cambia una volta sola, e solo a lui", async () => {
    const sql = readFileSync("supabase/migrations/20261225140000_nome_master.sql", "utf8");
    const names = async () => (await db.query(`select id, full_name from profiles where id in ('${ids.master}', '${ids.coach}') order by full_name`)).rows.map(r => r.full_name);
    await db.exec("update profiles set full_name = 'DuxNave' where full_name in ('master', 'coach')");
    await db.exec(sql);
    expect(await names()).toEqual(["DuxNave", "MasterNave"]); // chi non è il master non si tocca
    await db.exec(`update profiles set full_name = case when is_master then 'Scelto dopo' else 'coach' end where id in ('${ids.master}', '${ids.coach}')`);
    await db.exec(sql);
    expect(await names()).toEqual(["Scelto dopo", "coach"]);
  });

  it("solo il master legge persone, collegamenti e stato del sistema", async () => {
    for (const who of ["athlete", "coach"]) {
      await fails(who, "select * from master_people()");
      await fails(who, "select * from master_connections()");
      await fails(who, "select master_system_status()");
    }
    const people = await rows("master", "select * from master_people()");
    expect(people).toHaveLength(4);
    expect(people.find(p => p.id === ids.athlete)).toMatchObject({ email: "athlete@test.local", role: "athlete" });
    expect(people[0].last_sign_in_at).not.toBeNull();
  });

  it("i collegamenti si vedono come sì/no, senza token né indirizzi", async () => {
    const conns = await rows("master", "select * from master_connections()");
    const a = conns.find(c => c.user_id === ids.athlete);
    expect(a).toMatchObject({ calendar: true, telegram: false, health: false, push_devices: 1 });
    expect(Object.keys(a).some(k => /token|hash|endpoint|chat|p256|auth/.test(k))).toBe(false);
    const [{ master_system_status: s }] = await rows("master", "select master_system_status()");
    expect(s).toMatchObject({ push_devices: 1, calendar_users: 1, alerts_late: 0, cron: null });
  });

  it("collega, sposta e chiude i rapporti solo il master", async () => {
    await fails("coach", `select master_move_link('${link}', '${ids.other}')`);
    await fails("athlete", `select master_link('${ids.athlete}', '${ids.other}', array['training'])`);
    const [{ master_move_link: moved }] = await rows("master", `select master_move_link('${link}', '${ids.other}')`);
    const all = await rows("master", `select id, professional_id, status, modules from care_links where athlete_id = '${ids.athlete}' order by started_at, id`);
    expect(all.find(l => l.id === link).status).toBe("ended");
    expect(all.find(l => l.id === moved)).toMatchObject({ professional_id: ids.other, status: "active", modules: ["training", "nutrition"] });
    // Il coach di prima non vede più l'atleta tra quelli attivi.
    expect(await rows("coach", `select 1 from care_links where athlete_id = '${ids.athlete}' and status = 'active'`)).toHaveLength(0);
    // Riattivare il primo coach riusa il rapporto esistente.
    const [{ master_link: again }] = await rows("master", `select master_link('${ids.athlete}', '${ids.coach}', array['checkin'])`);
    expect(again).toBe(link);
  });

  it("non collega due atleti né un atleta senza moduli", async () => {
    await expect(rows("master", `select master_link('${ids.athlete}', '${ids.athlete}', array['training'])`)).rejects.toThrow();
    await expect(rows("master", `select master_link('${ids.coach}', '${ids.other}', array['training'])`)).rejects.toThrow(/not_athlete/);
    await expect(rows("master", `select master_link('${ids.athlete}', '${ids.other}', array[]::text[])`)).rejects.toThrow(/no_modules/);
  });

  it("rinnova gli inviti non usati", async () => {
    const [{ id }] = (await db.query(`insert into invites (email, invited_by, expires_at) values ('nuovo@test.local', '${ids.coach}', now() - interval '1 day') returning id`)).rows;
    await fails("coach", `select master_invite_renew('${id}')`);
    await rows("master", `select master_invite_renew('${id}')`);
    const [{ ok }] = (await db.query(`select expires_at > now() + interval '6 days' ok from invites where id = '${id}'`)).rows;
    expect(ok).toBe(true);
  });
});
