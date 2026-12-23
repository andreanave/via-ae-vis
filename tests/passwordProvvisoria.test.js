// Password provvisoria creata dal master (22/12): chi può, cosa cambia, cosa resta scritto.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  master: "00000000-0000-0000-0000-0000000000aa",
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  demo: "00000000-0000-0000-0000-00000000000d",
};
let db;
const call = async (who, target) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[who]}', false);`);
  try { return (await db.query(`select public.master_temp_password('${target}') pw`)).rows[0].pw; } finally {
    await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
  }
};
const setEmail = async (who, target, mail) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[who]}', false);`);
  try { return (await db.query("select public.master_set_email($1, $2) m", [target, mail])).rows[0].m; } finally {
    await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
  }
};
const admin = async sql => (await db.query(sql)).rows;

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  // Come sul progetto vero: pgcrypto nello schema extensions.
  await db.exec(`create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
    alter table auth.users add column if not exists encrypted_password text, add column if not exists recovery_token text,
      add column if not exists updated_at timestamptz, add column if not exists email_confirmed_at timestamptz,
      add column if not exists raw_app_meta_data jsonb, add column if not exists email_change text,
      add column if not exists email_change_token_new text, add column if not exists email_change_token_current text;
    create table if not exists auth.one_time_tokens (user_id uuid);
    create table if not exists auth.identities (user_id uuid, provider text, identity_data jsonb, updated_at timestamptz);`);
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data, encrypted_password, recovery_token) values ($1, $2, $3, 'vecchia', 'link')",
      [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.master}');
    update profiles set is_master = true where id = '${ids.master}';
    update profiles set is_demo = true where id = '${ids.demo}';
    insert into auth.sessions (user_id, updated_at) values ('${ids.athlete}', now()), ('${ids.coach}', now());
    insert into auth.one_time_tokens values ('${ids.athlete}'), ('${ids.coach}');
    insert into auth.identities (user_id, provider, identity_data) values ('${ids.athlete}', 'email', '{"sub":"a","email":"athlete@test.local"}');`);
}, 120_000);

describe("password provvisoria", () => {
  it("la crea solo il master, mai per sé o per l'atleta di prova", async () => {
    await expect(call("athlete", ids.coach)).rejects.toThrow(/forbidden/);
    await expect(call("coach", ids.athlete)).rejects.toThrow(/forbidden/);
    await expect(call("master", ids.master)).rejects.toThrow(/master_locked/);
    await expect(call("master", ids.demo)).rejects.toThrow(/demo_no_login/);
    await expect(call("master", "00000000-0000-0000-0000-0000000000ff")).rejects.toThrow(/person_not_found/);
    expect(await admin("select 1 from auth.users where encrypted_password <> 'vecchia'")).toHaveLength(0);
  });

  it("chi non è entrato non può nemmeno chiamarla", async () => {
    await db.exec("set role anon");
    await expect(db.query(`select public.master_temp_password('${ids.athlete}')`)).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
  });

  it("cambia l'impronta, chiude le sessioni, annulla il link di recupero e obbliga a sceglierne una propria", async () => {
    const pw = await call("master", ids.athlete);
    expect(pw).toMatch(/^[0-9a-hjkmnp-tv-z]{4}(-[0-9a-hjkmnp-tv-z]{4}){3}$/);
    const [u] = await admin(`select encrypted_password = extensions.crypt('${pw}', encrypted_password) ok, encrypted_password h, recovery_token, raw_user_meta_data m from auth.users where id = '${ids.athlete}'`);
    expect(u.ok).toBe(true);
    expect(u.h).toMatch(/^\$2a\$10\$/);
    expect(u.recovery_token).toBe("");
    expect(u.m).toEqual({ full_name: "athlete", must_change_password: true });
    expect(await admin(`select user_id from auth.one_time_tokens`)).toEqual([{ user_id: ids.coach }]);
    expect(await admin(`select user_id from auth.sessions`)).toEqual([{ user_id: ids.coach }]);
    expect(await call("master", ids.athlete)).not.toBe(pw);
  });

  it("nel registro c'è l'operazione e non la password", async () => {
    const pw = await call("master", ids.coach);
    const log = await admin("select action, target_name, detail from master_log where action = 'temp_password' order by id desc limit 1");
    expect(log).toEqual([{ action: "temp_password", target_name: "coach", detail: {} }]);
    expect(JSON.stringify(await admin("select * from master_log"))).not.toContain(pw);
  });
});

describe("cambio dell'e-mail di accesso", () => {
  it("lo fa solo il master, con un indirizzo valido e libero", async () => {
    await expect(setEmail("coach", ids.athlete, "a@example.com")).rejects.toThrow(/forbidden/);
    await expect(setEmail("athlete", ids.athlete, "a@example.com")).rejects.toThrow(/forbidden/);
    await expect(setEmail("master", ids.master, "a@example.com")).rejects.toThrow(/master_locked/);
    await expect(setEmail("master", ids.demo, "a@example.com")).rejects.toThrow(/demo_no_login/);
    await expect(setEmail("master", ids.athlete, "senza-chiocciola")).rejects.toThrow(/invalid_email/);
    await expect(setEmail("master", ids.athlete, "COACH@test.local")).rejects.toThrow(/email_taken/);
  });

  it("cambia account e identità, annulla i link chiesti prima e lascia password e sessioni", async () => {
    await admin(`insert into auth.sessions (user_id, updated_at) values ('${ids.athlete}', now())`);
    await admin(`insert into auth.one_time_tokens values ('${ids.athlete}')`);
    await admin(`update auth.users set email = 'athlete@test.it' where id = '${ids.athlete}'`);
    const [{ h }] = await admin(`select encrypted_password h from auth.users where id = '${ids.athlete}'`);
    expect(await setEmail("master", ids.athlete, " Atleta+Prova@Example.com ")).toBe("atleta+prova@example.com");
    await setEmail("master", ids.athlete, "seconda@example.com");
    const [u] = await admin(`select email, encrypted_password h, raw_app_meta_data->>'seed_email' s from auth.users where id = '${ids.athlete}'`);
    expect(u).toEqual({ email: "seconda@example.com", h, s: "athlete@test.it" }); // resta il primo indirizzo
    expect((await admin(`select identity_data d from auth.identities where user_id = '${ids.athlete}'`))[0].d).toEqual({ sub: "a", email: "seconda@example.com" });
    expect(await admin(`select 1 from auth.one_time_tokens where user_id = '${ids.athlete}'`)).toHaveLength(0);
    expect(await admin(`select 1 from auth.sessions where user_id = '${ids.athlete}'`)).toHaveLength(1);
    expect((await admin("select action, detail from master_log order by id desc limit 1"))[0]).toEqual({ action: "email", detail: {} });
  });
});
