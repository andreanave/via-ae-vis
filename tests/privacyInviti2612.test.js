// Privacy e inviti per atleti veri (Nave 26/12): 16 anni e consenso verso lo studio, link aperto, inviti dello studio, cancellazione chiesta.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const id = n => `00000000-0000-0000-0000-0000000000${n}`;
const P = { master: id("f1"), owner: id("c1"), member: id("c2"), rival: id("c3"), free: id("c4"), ann: id("a1"), bob: id("a2"), old: id("a3"), eve: id("a4") };
const STUDIO = id("d1"), OTHER = id("d2");
const mail = u => `${u}@test.local`;
let db;
const q = async (sql, p) => (await db.query(sql, p)).rows;
const as = async (who, fn) => {
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.email', $2, false)", [who || "", who ? mail(who) : ""]);
  await db.exec(`set role ${who ? "authenticated" : "anon"}`);
  try { return await fn(); } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.email', '', false);"); }
};
const run = (who, sql, p) => as(who, () => q(sql, p));
const one = async (who, sql, p) => (await run(who, sql, p))[0];
const fails = (who, sql, p, why) => expect(run(who, sql, p)).rejects.toThrow(why);
const invite = (who, coach, email = "", name = "") => one(who, "select invite_athlete($1, $2, $3, array['training','checkin']) as t", [coach, email, name]).then(r => r.t);
const ACCEPT = "select accept_invite($1, true, true, 'v1') as l";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [k, x] of Object.entries(P)) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [x, mail(x), JSON.stringify({ full_name: k })]);
  await db.exec(`update profiles set role = 'professional' where id in ('${P.master}', '${P.owner}', '${P.member}', '${P.rival}', '${P.free}');
    update profiles set is_master = true where id = '${P.master}';
    insert into studios (id, name, created_by) values ('${STUDIO}', 'Studio Uno', '${P.master}'), ('${OTHER}', 'Studio Due', '${P.master}');
    insert into studio_members (studio_id, profile_id, role) values ('${STUDIO}', '${P.owner}', 'owner'), ('${STUDIO}', '${P.member}', 'member'), ('${OTHER}', '${P.rival}', 'owner');
    insert into care_links (athlete_id, professional_id, modules) values ('${P.old}', '${P.member}', array['training','checkin']);`);
}, 120_000);

describe("titolare dei dati", () => {
  it("lo scrive il titolare dello studio, non un coach né un altro studio", async () => {
    await run(P.owner, "insert into privacy_controllers (studio_id, name, email) values ($1, 'Uno SRLS', 'privacy@uno.test')", [STUDIO]);
    await fails(P.member, "insert into privacy_controllers (studio_id, name) values ($1, 'x')", [STUDIO], "row-level security");
    await fails(P.rival, "insert into privacy_controllers (studio_id, name) values ($1, 'x')", [STUDIO], "row-level security");
    await run(P.rival, "update privacy_controllers set name = 'x'");
    expect(await run(P.rival, "select * from privacy_controllers")).toEqual([]);
    expect(await q("select name from privacy_controllers order by name")).toEqual([{ name: "Andrea Navetta (NaveLab)" }, { name: "Uno SRLS" }]);
    await run(P.master, "update privacy_controllers set address = 'Via Prova 1' where studio_id is null");
    await fails(P.owner, "insert into privacy_controllers (studio_id, name) values (null, 'x')", [], "row-level security");
  });
});

describe("inviti", () => {
  it("ognuno invita per il suo studio", async () => {
    await invite(P.member, P.member, "uno@test.local");
    await invite(P.owner, P.member, "due@test.local");
    await invite(P.master, P.rival, "tre@test.local");
    await fails(P.member, "select invite_athlete($1, 'x@test.local', '', array['training'])", [P.owner], "forbidden");
    await fails(P.owner, "select invite_athlete($1, 'x@test.local', '', array['training'])", [P.rival], "forbidden");
    await fails(P.ann, "select invite_athlete($1, 'x@test.local', '', array['training'])", [P.ann], "forbidden");
    await fails(P.owner, "select master_solo_link('')", [], "forbidden");
    expect((await run(P.owner, "select email from invites order by email")).map(r => r.email)).toEqual(["due@test.local", "uno@test.local"]);
    expect((await run(P.owner, "select full_name from my_studio_coaches()")).map(r => r.full_name)).toEqual(["owner", "member"]);
    expect(await run(P.member, "select * from my_studio_coaches()")).toEqual([]);
    const [tre] = await q("select id from invites where email = 'tre@test.local'");
    await fails(P.owner, "select invite_renew($1)", [tre.id], "invite_not_found");
    await run(P.owner, "delete from invites where email in ('uno@test.local', 'tre@test.local')");
    expect((await q("select email from invites order by email")).map(r => r.email)).toEqual(["due@test.local", "tre@test.local"]);
  });

  it("la stessa e-mail rinnova l'invito in attesa", async () => {
    expect(await invite(P.member, P.member, "Quattro@test.local ")).toBe(await invite(P.owner, P.member, "quattro@test.local"));
  });

  it("un link aperto non può essere di un coach", async () => {
    await fails(P.master, "insert into invites (email, invited_by, kind, open) values ('', $1, 'professional', true)", [P.master], "invites_open_check");
    await fails(P.member, "insert into invites (email, invited_by) values ('', $1)", [P.member], "invites_open_check");
  });

  it("chi apre un link aperto scrive la sua e-mail, poche volte e senza mostrarla", async () => {
    const t = await invite(P.member, P.member);
    expect(await one(null, "select email, status, open from invite_preview($1)", [t])).toEqual({ email: "", status: "valid", open: true });
    expect((await one(null, "select invite_privacy($1) as c", [t])).c).toMatchObject({ name: "Uno SRLS", email: "privacy@uno.test" });
    await fails(null, "select invite_use_email($1, 'storta')", [t], "invalid_email");
    for (let i = 0; i < 5; i += 1) await run(null, "select invite_use_email($1, $2)", [t, `n${i}@test.local`]);
    await run(null, "select invite_use_email($1, 'n4@test.local')", [t]);
    await fails(null, "select invite_use_email($1, 'n9@test.local')", [t], "invite_too_many");
    expect((await one(null, "select email from invite_preview($1)", [t])).email).toBe("");
    const closed = await invite(P.member, P.member, "chiuso@test.local");
    await fails(null, "select invite_use_email($1, 'altro@test.local')", [closed], "invite_not_found");
  });
});

describe("entrare", () => {
  it("vuole 16 anni e consenso, e scrive verso chi", async () => {
    const t = await invite(P.owner, P.member);
    await fails(P.ann, "select accept_invite($1)", [t], "adult_required");
    await fails(P.ann, "select accept_invite($1, true, false, 'v1')", [t], "solo_consent_required");
    expect(await q("select 1 from care_links where athlete_id = $1", [P.ann])).toEqual([]);
    await run(P.ann, ACCEPT, [t]);
    await fails(P.bob, ACCEPT, [t], "invite_already_used");
    expect(await q("select professional_id, studio_id, status from care_links where athlete_id = $1", [P.ann])).toEqual([{ professional_id: P.member, studio_id: STUDIO, status: "active" }]);
    const [c] = await run(P.ann, "select studio_id, professional_id, version, controller from privacy_consents");
    expect(c).toMatchObject({ studio_id: STUDIO, professional_id: null, version: "v1", controller: { name: "Uno SRLS" } });
    expect((await one(P.ann, "select privacy_state() as s")).s.controllers[0].consent_at).toBeTruthy();
    expect((await q("select email from invites where token = $1", [t]))[0].email).toBe(mail(P.ann));
  });

  it("un invito con l'e-mail resta di quella persona", async () => {
    const t = await invite(P.free, P.free, mail(P.bob));
    await fails(P.eve, ACCEPT, [t], "invite_email_mismatch");
    await run(P.bob, ACCEPT, [t]);
    // Coach senza studio: risponde lui.
    expect((await run(P.bob, "select professional_id, studio_id, controller from privacy_consents"))[0]).toMatchObject({ professional_id: P.free, studio_id: null, controller: { name: "free" } });
  });

  it("da soli con un link aperto: titolare NaveLab", async () => {
    const { t } = await one(P.master, "select master_solo_link('Eva') as t");
    expect((await one(null, "select invite_privacy($1) as c", [t])).c).toMatchObject({ name: "Andrea Navetta (NaveLab)", address: "Via Prova 1" });
    await fails(P.eve, ACCEPT, [t], "solo_consent_required");
    await fails(P.eve, "select accept_solo_invite($1, false, true, 'v1')", [t], "adult_required");
    await run(P.eve, "select accept_solo_invite($1, true, true, 'v1')", [t]);
    expect((await one(P.eve, "select solo_for() as s")).s.solo).toBe(true);
  });
});

describe("chi usava già l'app", () => {
  it("conferma una volta e ognuno vede solo i propri consensi", async () => {
    const state = async () => (await one(P.old, "select privacy_state() as s")).s;
    expect((await state()).controllers).toEqual([expect.objectContaining({ name: "Uno SRLS", consent_at: null })]);
    await fails(P.old, "select privacy_consent_give(true, false, 'v1')", [], "solo_consent_required");
    await fails(P.old, "insert into privacy_consents (athlete_id, version) values ($1, 'x')", [P.old], "permission denied");
    await run(P.old, "select privacy_consent_give(true, true, 'v1')");
    await run(P.old, "select privacy_consent_give(true, true, 'v1')");
    expect((await state()).controllers[0].consent_at).toBeTruthy();
    expect(await run(P.old, "select athlete_id from privacy_consents")).toEqual([{ athlete_id: P.old }]);
    expect(await run(P.member, "select * from privacy_consents")).toEqual([]);
    expect((await one(P.member, "select privacy_state() as s")).s).toEqual({});
    expect((await run(P.master, "select 1 from privacy_consents")).length).toBe(3);
  });

  it("ritirando il consenso il coach non vede più niente, lo storico resta", async () => {
    await q("insert into daily_entries (athlete_id, day, moment, status) values ($1, '2026-12-20', 'morning', 'draft')", [P.old]);
    expect((await run(P.member, "select 1 from daily_entries where athlete_id = $1", [P.old])).length).toBe(1);
    await run(P.old, "select privacy_consent_withdraw()");
    expect(await run(P.member, "select 1 from daily_entries where athlete_id = $1", [P.old])).toEqual([]);
    expect((await q("select 1 from daily_entries where athlete_id = $1", [P.old])).length).toBe(1);
    expect((await q("select revoked_at from privacy_consents where athlete_id = $1", [P.old]))[0].revoked_at).toBeTruthy();
    await run(P.old, ACCEPT, [await invite(P.member, P.member)]);
    expect((await q("select 1 from privacy_consents where athlete_id = $1", [P.old])).length).toBe(2);
  });
});

describe("cancellazione", () => {
  it("la chiede l'atleta, può ripensarci, e avvisa coach e master", async () => {
    await run(P.old, "select account_deletion_request()");
    await run(P.old, "select account_deletion_request()");
    expect((await q("select recipient_id from notifications where title like '%chiede di cancellare%' order by 1")).map(r => r.recipient_id)).toEqual([P.member, P.master].sort());
    await run(P.old, "select account_deletion_request(true)");
    expect((await one(P.old, "select privacy_state() as s")).s.deletion_at).toBe(null);
    await fails(P.member, "select account_deletion_request()", [], "forbidden");
  });

  it("la esegue solo il master, solo se chiesta, scrivendo ELIMINA e senza file rimasti", async () => {
    const del = "select master_delete_account($1, 'elimina')";
    await fails(P.master, del, [P.old], "deletion_not_requested");
    await run(P.old, "select account_deletion_request()");
    await fails(P.member, del, [P.old], "forbidden");
    await fails(P.master, "select master_delete_account($1, 'si')", [P.old], "confirmation_required");
    await q("insert into storage.objects (bucket_id, name) values ('avatars', $1), ('avatars', $2)", [`${P.old}/a.jpg`, `${P.ann}/a.jpg`]);
    await fails(P.master, del, [P.old], "files_left");
    expect(await run(P.master, "select name from master_deletion_files($1)", [P.old])).toEqual([{ name: `${P.old}/a.jpg` }]);
    await run(P.master, "delete from storage.objects where bucket_id = 'avatars'");
    expect((await q("select name from storage.objects where bucket_id = 'avatars'")).map(r => r.name)).toEqual([`${P.ann}/a.jpg`]);
    await run(P.master, del, [P.old]);
    expect(await q("select 1 from auth.users where id = $1 union all select 1 from daily_entries where athlete_id = $1", [P.old])).toEqual([]);
    expect((await q("select target_name from master_log where action = 'deletion_done'")).length).toBe(1);
    expect((await q("select 1 from profiles where id = $1", [P.ann])).length).toBe(1);
  });
});
