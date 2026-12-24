// Link di attivazione e codice dal telefono (Nave 23/12): l'account passa alla persona vera senza perdere niente.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, describe, expect, it } from "vitest";

const id = s => `00000000-0000-0000-0000-${s.padStart(12, "0")}`;
const ids = { master: id("ff"), coach: id("c1"), atleta: id("a1"), altro: id("a2"), demo: id("d1") };
let db;
const all = async (sql, params) => (await db.query(sql, params)).rows;
const as = async (who, fn, { aal = "aal1", role = "authenticated" } = {}) => {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${ids[who] || ""}', false), set_config('request.jwt.claim.aal', '${aal}', false);`);
  try { return await fn(); } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.aal', '', false);"); }
};
const link = (target, mail, who = "master") => as(who, async () => (await all("select master_claim_link($1, $2) as t", [ids[target], mail]))[0].t);
const preview = token => as("", async () => (await all("select * from claim_preview($1)", [token]))[0], { role: "anon" });
const claim = (token, pw) => as("", async () => (await all("select claim_account($1, $2) as m", [token, pw]))[0].m, { role: "anon" });
// Tutto quello che è legato all'atleta, tabella per tabella.
const history = async who => {
  const out = {};
  for (const { t, c } of await all(`select conrelid::regclass::text as t, (select attname from pg_attribute where attrelid = conrelid and attnum = conkey[1]) as c
    from pg_constraint where contype = 'f' and confrelid = 'public.profiles'::regclass and conrelid::regclass::text <> 'account_claims' order by 1, 2`)) {
    out[`${t}.${c}`] = (await all(`select to_jsonb(x) as j from public.${t} x where ${c} = $1`, [ids[who]])).map(r => r.j);
  }
  return out;
};

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  await db.exec(`create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
    create table if not exists auth.one_time_tokens (user_id uuid);
    create table if not exists auth.identities (user_id uuid, provider text, identity_data jsonb, updated_at timestamptz);`);
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [k, uid] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data, encrypted_password) values ($1, $2, $3, 'vecchia')", [uid, `${k}@test.it`, JSON.stringify({ full_name: k })]);
    await db.query("insert into auth.identities (user_id, provider, identity_data) values ($1, 'email', $2)", [uid, JSON.stringify({ sub: uid, email: `${k}@test.it` })]);
    await db.query("insert into auth.sessions (user_id) values ($1)", [uid]);
  }
  await db.exec(`update profiles set role = 'professional' where id = '${ids.coach}'; update profiles set is_master = true where id = '${ids.master}';
    update profiles set is_demo = true where id = '${ids.demo}';
    insert into studios (id, name, brand_name, created_by) values ('${id("5")}', 'Uno', 'Studio Uno', '${ids.coach}');
    insert into studio_members (studio_id, profile_id, role) values ('${id("5")}', '${ids.coach}', 'owner');
    insert into care_links (id, athlete_id, professional_id, studio_id, modules) values ('${id("1")}', '${ids.atleta}', '${ids.coach}', '${id("5")}', array['training','nutrition','checkin']);
    insert into daily_entries (athlete_id, day, moment, values) values ('${ids.atleta}', '2026-12-01', 'morning', '{"weight":70}'), ('${ids.atleta}', '2026-12-02', 'morning', '{"weight":71}');
    insert into meal_logs (athlete_id, day, kind, item_key, item_name, status, created_by) values ('${ids.atleta}', '2026-12-01', 'meal', 'pranzo', 'Pranzo', 'done', '${ids.atleta}');
    insert into programs (id, athlete_id, professional_id, name, status) values ('${id("9")}', '${ids.atleta}', '${ids.coach}', 'Scheda', 'active');
    insert into workout_logs (id, athlete_id, program_id, performed_on) values ('${id("8")}', '${ids.atleta}', '${id("9")}', '2026-12-01');
    insert into messages (care_link_id, sender_id, body) values ('${id("1")}', '${ids.atleta}', 'Ciao'), ('${id("1")}', '${ids.coach}', 'Ciao a te');`);
});

describe("link di attivazione", () => {
  it("lo crea solo il master, e solo per account che possono passare di mano", async () => {
    await expect(link("atleta", "vera@posta.it", "coach")).rejects.toThrow(/forbidden/);
    await expect(link("master", "vera@posta.it")).rejects.toThrow(/master_locked/);
    await expect(link("demo", "vera@posta.it")).rejects.toThrow(/demo_no_login/);
    await expect(link("atleta", "non una mail")).rejects.toThrow(/invalid_email/);
    await expect(link("atleta", "ALTRO@test.it")).rejects.toThrow(/email_taken/);
  });

  it("finché non si usa non cambia niente, e nel database c'è solo l'impronta", async () => {
    const t = await link("atleta", " Vera@Posta.it ");
    expect((await all("select email, encrypted_password from auth.users where id = $1", [ids.atleta]))[0]).toEqual({ email: "atleta@test.it", encrypted_password: "vecchia" });
    expect(JSON.stringify(await all("select * from account_claims"))).not.toContain(t);
    expect(await preview(t)).toMatchObject({ full_name: "atleta", email: "vera@posta.it", status: "valid", brand_name: "Studio Uno" });
    for (const role of ["anon", "authenticated"]) await expect(as("coach", () => all("select * from account_claims"), { role })).rejects.toThrow(/permission denied/);
  });

  it("un link nuovo annulla quello di prima; codici a caso non valgono", async () => {
    const first = await link("atleta", "vera@posta.it");
    const second = await link("atleta", "vera@posta.it");
    expect(await preview(first)).toBeUndefined();
    await expect(claim(first, "password-lunga")).rejects.toThrow(/claim_not_found/);
    await expect(claim(id("123"), "password-lunga")).rejects.toThrow(/claim_not_found/);
    expect((await preview(second)).status).toBe("valid");
  });

  it("la persona sceglie la password: stesso account, stessa storia, dispositivi vecchi fuori", async () => {
    const t = await link("atleta", "vera@posta.it");
    const before = await history("atleta");
    expect(Object.values(before).flat().length).toBeGreaterThanOrEqual(6);
    await expect(claim(t, "corta")).rejects.toThrow(/password_short/);
    await expect(claim(t, "è".repeat(40))).rejects.toThrow(/password_long/);
    expect(await claim(t, "password-lunga")).toBe("vera@posta.it");
    expect(await history("atleta")).toEqual(before);
    const [u] = await all(`select email, encrypted_password = extensions.crypt('password-lunga', encrypted_password) as pw, raw_app_meta_data as meta from auth.users where id = $1`, [ids.atleta]);
    expect(u).toMatchObject({ email: "vera@posta.it", pw: true, meta: { seed_email: "atleta@test.it" } });
    expect(u.meta.claimed_at).toBeTruthy();
    expect((await all("select identity_data->>'email' as e from auth.identities where user_id = $1", [ids.atleta]))[0].e).toBe("vera@posta.it");
    expect(await all("select 1 from auth.sessions where user_id = $1", [ids.atleta])).toEqual([]);
    await expect(claim(t, "un-altra-password")).rejects.toThrow(/claim_used/);
    expect(await preview(t)).toMatchObject({ status: "used", email: null });
  });

  it("scaduto o con l'e-mail presa nel frattempo: non passa", async () => {
    const t = await link("altro", "altra@posta.it");
    await db.query("update account_claims set expires_at = now() - interval '1 minute' where profile_id = $1", [ids.altro]);
    expect((await preview(t)).status).toBe("expired");
    await expect(claim(t, "password-lunga")).rejects.toThrow(/claim_expired/);
    const t2 = await link("altro", "nuova@posta.it");
    await db.query("insert into auth.users (id, email) values ($1, 'nuova@posta.it')", [id("77")]);
    await expect(claim(t2, "password-lunga")).rejects.toThrow(/email_taken/);
  });

  it("i dati di prova si fermano se un account è già di una persona vera", async () => {
    await expect(db.exec(`begin; ${readFileSync("supabase/seed/demo.sql", "utf8")} commit;`)).rejects.toThrow(/persone vere/);
    await db.exec("rollback");
    expect((await all("select email from auth.users where id = $1", [ids.atleta]))[0].email).toBe("vera@posta.it");
  });
});

describe("codice dal telefono", () => {
  const see = (who, aal) => as(who, async () => (await all("select count(*)::int as n from daily_entries"))[0].n, { aal });
  const request = (who, aal) => as(who, () => all("select check_request()"), { aal });

  it("chi non l'ha attivato entra come prima", async () => {
    expect(await see("coach", "aal1")).toBe(2);
    await request("coach", "aal1");
    await as("", () => all("select check_request()"), { role: "anon" });
  });

  it("chi l'ha attivato deve aver scritto il codice, anche se la password è giusta", async () => {
    for (const who of ["coach", "master"]) await db.query("insert into auth.mfa_factors (user_id, status) values ($1, 'verified')", [ids[who]]);
    expect(await see("coach", "aal1")).toBe(0);
    expect(await see("coach", "aal2")).toBe(2);
    await expect(request("coach", "aal1")).rejects.toThrow(/mfa_required/);
    await request("coach", "aal2");
    await expect(link("altro", "x@posta.it")).rejects.toThrow(/forbidden/);
    expect((await as("master", () => all("select is_master() as m"), { aal: "aal2" }))[0].m).toBe(true);
  });

  it("un codice lasciato a metà (mai confermato) non chiude fuori nessuno", async () => {
    await db.query("insert into auth.mfa_factors (user_id, status) values ($1, 'unverified')", [ids.altro]);
    await request("altro", "aal1");
  });

  it("il master lo toglie a un coach che ha perso il telefono, non a sé stesso", async () => {
    const reset = (who, target, aal = "aal2") => as(who, async () => (await all("select master_reset_mfa($1) as n", [ids[target]]))[0].n, { aal });
    await expect(reset("altro", "coach", "aal1")).rejects.toThrow(/forbidden/);
    await expect(reset("master", "master")).rejects.toThrow(/master_locked/);
    expect(await reset("master", "coach")).toBe(1);
    expect(await see("coach", "aal1")).toBe(2);
  });

  it("chi viene sospeso resta fuori subito, senza aspettare la scadenza dell'accesso", async () => {
    await db.query("update profiles set suspended_at = now() where id = $1", [ids.altro]);
    await expect(request("altro", "aal1")).rejects.toThrow(/account_suspended/);
  });
});
