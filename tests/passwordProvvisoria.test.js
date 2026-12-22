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
const admin = async sql => (await db.query(sql)).rows;

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  // Come sul progetto vero: pgcrypto nello schema extensions.
  await db.exec(`create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
    alter table auth.users add column if not exists encrypted_password text, add column if not exists recovery_token text,
      add column if not exists updated_at timestamptz;`);
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data, encrypted_password, recovery_token) values ($1, $2, $3, 'vecchia', 'link')",
      [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.master}');
    update profiles set is_master = true where id = '${ids.master}';
    update profiles set is_demo = true where id = '${ids.demo}';
    insert into auth.sessions (user_id, updated_at) values ('${ids.athlete}', now()), ('${ids.coach}', now());`);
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
