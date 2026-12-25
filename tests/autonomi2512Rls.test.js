// Atleti autonomi (Nave 24/12): ognuno scrive scheda, dieta e check-in solo per sé; un coach che arriva prende i suoi moduli
// e quando va via non vede più niente; lo storico resta; la Gestione legge solo con il permesso.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { normalizeConfig } from "../src/lib/checkinFields.js";

const id = n => `00000000-0000-0000-0000-0000000000${n}`;
const solo = id("a1"), other = id("a2"), followed = id("a3"), coach = id("c1"), master = id("f1");
const mail = u => `${u}@test.local`;
let db, version = 0;
const q = async (sql, p) => (await db.query(sql, p)).rows;
const as = async (who, fn) => {
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.email', $2, false)", [who, mail(who)]);
  await db.exec("set role authenticated");
  try { return await fn(); } finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.email', '', false);"); }
};
const fails = (who, sql, p, why) => expect(as(who, () => q(sql, p))).rejects.toThrow(why);
const one = async (who, sql, p) => (await as(who, () => q(sql, p)))[0];
const invite = async (who = solo) => (await one(master, "select master_invite_solo($1, 'Anna Prova') as t", [mail(who)])).t;
const newProgram = (who, athlete, name) => one(who, "insert into programs (athlete_id, professional_id, name) values ($1, $2, $3) returning id", [athlete, who, name]).then(r => r.id);
const newPlan = (who, athlete, title) => one(who, "insert into nutrition_plans (athlete_id, created_by, title, version, content) values ($1, $2, $3, $4, '{}') returning id", [athlete, who, title, (version += 1)]).then(r => r.id);
const link = modules => q("insert into care_links (athlete_id, professional_id, modules) values ($1, $2, $3) on conflict (athlete_id, professional_id) do update set status = 'active', ended_at = null, modules = excluded.modules returning id", [solo, coach, modules]).then(r => r[0].id);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const x of [solo, other, followed, coach, master]) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}')", [x, mail(x)]);
  await db.exec(`update profiles set role = 'professional' where id = '${coach}'; update profiles set is_master = true where id = '${master}';
    insert into care_links (athlete_id, professional_id, modules) values ('${followed}', '${coach}', array['training','nutrition','checkin']);
    update ai_config set enabled = true;`);
}, 120_000);

describe("invito", () => {
  it("lo crea solo il master, una volta per persona", async () => {
    await fails(coach, "select master_invite_solo('x@test.local', '')", [], "forbidden");
    await fails(coach, "insert into invites (email, invited_by, kind) values ('x@test.local', $1, 'solo')", [coach], "row-level security");
    await fails(master, "select master_invite_solo($1, '')", [mail(followed)], "already_linked");
    await fails(master, "select master_invite_solo($1, '')", [mail(coach)], "already_professional");
    expect(await invite()).toBe(await invite());
  });

  it("vuole maggiore età e consenso, e non passa dalla strada degli atleti di un coach", async () => {
    const t = await invite();
    await fails(solo, "select accept_solo_invite($1, false, true, 'v1')", [t], "adult_required");
    await fails(solo, "select accept_solo_invite($1, true, false, 'v1')", [t], "solo_consent_required");
    await fails(other, "select accept_solo_invite($1, true, true, 'v1')", [t], "invite_email_mismatch");
    await fails(solo, "select accept_invite($1)", [t], "solo_consent_required");
    expect(await q("select 1 from care_links where athlete_id = $1", [solo])).toEqual([]);
    await fails(solo, "insert into solo_athletes (athlete_id, consent_version) values ($1, 'x')", [solo], "permission denied");
    await fails(solo, "select solo_start('x')", [], "permission denied");
    await as(solo, () => q("select accept_solo_invite($1, true, true, 'v1')", [t]));
    await fails(solo, "select accept_solo_invite($1, true, true, 'v1')", [t], "invite_already_used");
    expect((await one(solo, "select solo_for() as s")).s).toMatchObject({ solo: true, followed: false, modules: ["training", "nutrition", "checkin"] });
    expect((await one(solo, "select full_name from profiles where id = $1", [solo])).full_name).toBe("Anna Prova");
    expect((await q("select meal_text or meal_photo or label or recipe or program or ask as ia from ai_access where athlete_id = $1", [solo]))[0].ia).toBe(false);
  });

  it("parte con un check-in breve che l'app sa leggere", async () => {
    const { config } = await one(solo, "select config from checkin_settings where athlete_id = $1", [solo]);
    const c = normalizeConfig(config);
    expect(c.morning).toEqual(["weight", "sleep_hours", "sleep_quality", "energy"]);
    expect(c.evening).toEqual(["day_notes"]);
    expect(c.weekly.filter(w => w.required).map(w => w.key)).toEqual(["weight", "sleep_hours", "workouts_done"]);
  });
});

describe("da solo", () => {
  it("scrive e attiva la propria scheda, senza avviso", async () => {
    const p = await newProgram(solo, solo, "Mia");
    const s = await one(solo, "insert into program_sessions (program_id, name, position) values ($1, 'A', 1) returning id", [p]);
    const e = await one(solo, "insert into exercises (owner_id, name) values ($1, 'Panca') returning id", [solo]);
    await as(solo, () => q("insert into session_exercises (session_id, name, position, exercise_id) values ($1, 'Panca', 1, $2)", [s.id, e.id]));
    await as(solo, () => q("select activate_program($1)", [p]));
    expect((await one(solo, "select status from programs where id = $1", [p])).status).toBe("active");
    expect(await q("select 1 from notifications where recipient_id = $1", [solo])).toEqual([]);
    expect(await as(coach, () => q("select 1 from exercises where owner_id = $1", [solo]))).toEqual([]);
  });

  it("carica e attiva la propria dieta, PDF compreso", async () => {
    const n = await newPlan(solo, solo, "Mia dieta");
    await as(solo, () => q("select activate_nutrition_plan($1)", [n]));
    expect((await one(solo, "select status from nutrition_plans where id = $1", [n])).status).toBe("active");
    await as(solo, () => q("insert into storage.objects (bucket_id, name) values ('nutrition-pdfs', $1)", [`${solo}/dieta.pdf`]));
    await fails(solo, "insert into storage.objects (bucket_id, name) values ('nutrition-pdfs', $1)", [`${other}/dieta.pdf`], "row-level security");
  });

  it("cambia il proprio check-in e scrive ricette sue", async () => {
    await as(solo, () => q("update checkin_settings set updated_by = $1, config = config || '{\"weekday\":1}' where athlete_id = $1", [solo]));
    expect((await one(solo, "select config->>'weekday' as w from checkin_settings where athlete_id = $1", [solo])).w).toBe("1");
    await as(solo, () => q("insert into recipes (professional_id, title, cat) values ($1, 'Mia ricetta', 'colazione')", [solo]));
  });

  it("non può niente per gli altri, e chi non è autonomo non può niente per sé", async () => {
    for (const [who, on] of [[solo, other], [solo, followed], [other, other], [followed, followed]]) {
      await expect(newProgram(who, on, "No")).rejects.toThrow("row-level security");
      await expect(newPlan(who, on, "No")).rejects.toThrow("row-level security");
      if (who !== solo) await fails(who, "insert into checkin_settings (athlete_id, updated_by, config) values ($1, $2, '{}')", [on, who], "row-level security");
    }
    expect(await as(other, () => q("select 1 from solo_athletes union all select 1 from programs where athlete_id = $1", [solo]))).toEqual([]);
    expect(await as(solo, () => q("select 1 from solo_config"))).toEqual([]);
    // Agenda e appunti dei coach non si aprono a chi è da solo.
    expect(await as(solo, () => q("select my_athletes()"))).toEqual([]);
  });

  it("riceve i promemoria del check-in", async () => {
    expect((await q("select checkin_people() as p")).map(r => r.p)).toContain(solo);
  });

  it("ha limiti suoi per l'IA, dopo che il master l'ha accesa", async () => {
    const begin = async (kind, n) => (await q("select ai_meal_begin($1, $2, $3) as r", [solo, kind, `richiesta-${kind}-${n}`]))[0].r;
    expect(await begin("program", 0)).toMatchObject({ ok: false, reason: "disabled" });
    await q("update ai_access set program = true, meal_text = true where athlete_id = $1", [solo]);
    for (const [kind, max] of [["program", 3], ["text", 5]]) {
      for (let n = 1; n <= max; n += 1) { const r = await begin(kind, n); expect(r.ok).toBe(true); await q("update ai_usage set status = 'ok' where id = $1", [r.id]); }
      expect(await begin(kind, 99)).toMatchObject({ ok: false, reason: "quota", limit: max });
    }
    await q("update solo_config set ai_global_daily = 8, ai_programs_daily = 9");
    expect(await begin("program", 100)).toMatchObject({ ok: false, reason: "global_quota" });
    await q("update solo_config set ai_global_daily = 100, ai_programs_daily = 3");
  });
});

describe("Gestione", () => {
  const seen = () => one(master, "select (select count(*)::int from programs where athlete_id = $1) as p, (select count(*)::int from nutrition_plans where athlete_id = $1) as n, (select count(*)::int from checkin_settings where athlete_id = $1) as c", [solo]);
  it("non legge i dati di un autonomo finché non dà il permesso, e solo per quei giorni", async () => {
    expect(await seen()).toEqual({ p: 0, n: 0, c: 0 });
    expect(await as(master, () => q("select 1 from session_exercises"))).toEqual([]);
    expect(await as(master, () => q("select 1 from storage.objects where bucket_id = 'nutrition-pdfs'"))).toEqual([]);
    await fails(master, "select * from master_records($1)", [solo], "solo_private");
    await fails(master, "select master_view_as($1)", [solo], "solo_private");
    await as(solo, () => q("select solo_support(7)"));
    expect(await seen()).toEqual({ p: 1, n: 1, c: 1 });
    await as(master, () => q("select master_view_as($1)", [solo]));
    await as(solo, () => q("select solo_support(0)"));
    expect(await seen()).toEqual({ p: 0, n: 0, c: 0 });
    await fails(other, "select solo_support(7)", [], "forbidden");
  });
  it("continua a leggere gli atleti seguiti da un coach", async () => {
    await newProgram(coach, followed, "Del coach");
    expect(await as(master, () => q("select 1 from programs where athlete_id = $1", [followed]))).toHaveLength(1);
  });
});

describe("arriva un coach, poi va via", () => {
  let l, theirs, draft;
  it("il coach prende solo i moduli che segue", async () => {
    l = await link(["training"]);
    expect((await one(solo, "select solo_for() as s")).s).toMatchObject({ solo: true, followed: true, modules: ["nutrition", "checkin"] });
    await expect(newProgram(solo, solo, "No")).rejects.toThrow("row-level security");
    expect((await as(coach, () => q("select name from programs where athlete_id = $1", [solo]))).map(r => r.name)).toEqual(["Mia"]);
    expect(await as(coach, () => q("select 1 from nutrition_plans where athlete_id = $1", [solo]))).toEqual([]);
    await newPlan(solo, solo, "Seconda");
    theirs = await newProgram(coach, solo, "Del coach");
    await as(coach, () => q("insert into program_sessions (program_id, name, position) values ($1, 'Coach A', 1)", [theirs]));
    await as(coach, () => q("select activate_program($1)", [theirs]));
    draft = await newProgram(coach, solo, "Bozza mai data");
    expect((await q("select title from notifications where recipient_id = $1", [solo])).map(r => r.title)).toEqual(["Nuova scheda di allenamento"]);
  });

  it("chi non può continuare da solo non interrompe per sbaglio", async () => {
    const [{ id: fl }] = await q("select id from care_links where athlete_id = $1", [followed]);
    await fails(followed, "select leave_coach($1)", [fl], "solo_closed");
    await fails(other, "select leave_coach($1)", [l], "link_not_found");
    await fails(coach, "select leave_coach($1)", [l], "link_not_found");
  });

  it("quando l'atleta interrompe, il coach non vede più niente e lo storico resta", async () => {
    await as(solo, () => q("select leave_coach($1)", [l]));
    expect(await as(coach, () => q("select 1 from programs where athlete_id = $1 union all select 1 from solo_athletes", [solo]))).toEqual([]);
    expect((await one(solo, "select solo_for() as s")).s).toMatchObject({ followed: false, modules: ["training", "nutrition", "checkin"] });
    // La scheda del coach resta attiva; la bozza che non ha mai consegnato non si vede.
    expect((await as(solo, () => q("select name, status from programs order by name"))).map(r => `${r.name}:${r.status}`)).toEqual(["Del coach:active", "Mia:archived"]);
    expect(await as(solo, () => q("select 1 from programs where id = $1", [draft]))).toEqual([]);
    expect(await as(solo, () => q("select 1 from brand_for()"))).toEqual([]);
  });

  it("la scheda del coach non si modifica né si elimina: se ne fa una copia", async () => {
    await as(solo, () => q("update programs set name = 'Mia ora', professional_id = $2 where id = $1", [theirs, solo]));
    await as(solo, () => q("delete from programs where id = $1", [theirs]));
    await as(solo, () => q("update program_sessions set name = 'X' where program_id = $1", [theirs]));
    await as(solo, () => q("delete from program_sessions where program_id = $1", [theirs]));
    await fails(solo, "insert into program_sessions (program_id, name, position) values ($1, 'X', 9)", [theirs], "row-level security");
    expect((await q("select p.name, p.professional_id, s.name as s from programs p join program_sessions s on s.program_id = p.id where p.id = $1", [theirs]))).toEqual([{ name: "Del coach", professional_id: coach, s: "Coach A" }]);
    const copy = await newProgram(solo, solo, "Copia");
    await as(solo, () => q("select activate_program($1)", [copy]));
    expect((await q("select status from programs where id = $1", [theirs]))[0].status).toBe("archived");
  });

  it("chi era seguito continua da solo solo quando il master lo permette", async () => {
    await q("update care_links set status = 'ended' where athlete_id = $1", [followed]);
    await fails(followed, "select go_solo(true, true, 'v1')", [], "solo_closed");
    await as(master, () => q("update solo_config set open = true"));
    await as(coach, () => q("update solo_config set open = false"));
    await fails(other, "select go_solo(true, true, 'v1')", [], "forbidden");
    await fails(coach, "select go_solo(true, true, 'v1')", [], "forbidden");
    await as(followed, () => q("select go_solo(true, true, 'v1')"));
    expect((await one(followed, "select solo_for() as s")).s.solo).toBe(true);
  });
});

describe("elimina il mio account", () => {
  it("solo chi è da solo, con la conferma scritta e senza file rimasti", async () => {
    await fails(other, "select delete_my_account('ELIMINA')", [], "solo_only");
    const l = await link(["nutrition"]);
    await fails(solo, "select delete_my_account('ELIMINA')", [], "solo_only");
    await q("update care_links set status = 'ended' where id = $1", [l]);
    await fails(solo, "select delete_my_account('sì')", [], "confirmation_required");
    await fails(solo, "select delete_my_account('elimina')", [], "files_left");
    expect(await as(solo, () => q("select bucket, name from my_files()"))).toEqual([{ bucket: "nutrition-pdfs", name: `${solo}/dieta.pdf` }]);
    await q("delete from storage.objects where bucket_id = 'nutrition-pdfs'");
    await as(solo, () => q("select delete_my_account('elimina')"));
    expect(await q("select 1 from profiles where id = $1 union all select 1 from programs where athlete_id = $1 union all select 1 from invites where lower(email) = $2 union all select 1 from auth.users where id = $1", [solo, mail(solo)])).toEqual([]);
  });
});
