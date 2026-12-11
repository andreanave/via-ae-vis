// Giro di sicurezza 10/12: collegamenti bloccati, registrazione solo con invito, catalogo solo per chi è dentro l'app.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  victim: "00000000-0000-0000-0000-00000000000b",
  coach: "00000000-0000-0000-0000-00000000000c",
  stranger: "00000000-0000-0000-0000-00000000000d",
  master: "00000000-0000-0000-0000-0000000000ff",
};
const email = key => `${key}@test.local`;
let db;
let linkId;

const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${email(key)}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql) => as(key, async () => (await db.query(sql)).rows);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) {
    await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  }
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, email(key), JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id = '${ids.coach}';
    update profiles set is_master = true where id = '${ids.master}';`);
  const r = await db.query(`insert into care_links (athlete_id, professional_id, modules)
    values ('${ids.athlete}', '${ids.coach}', array['training','nutrition','checkin']) returning id`);
  linkId = r.rows[0].id;
});

describe("collegamenti coach-atleta", () => {
  it("il coach non può spostare il collegamento su un altro atleta", async () => {
    await expect(rows("coach", `update care_links set athlete_id = '${ids.victim}' where id = '${linkId}'`))
      .rejects.toThrow(/link_identity_locked/);
    await expect(rows("coach", `update care_links set studio_id = gen_random_uuid() where id = '${linkId}'`))
      .rejects.toThrow();
  });

  it("il coach cambia ancora i campi suoi (Telegram, community, fine avvio)", async () => {
    await rows("coach", `update care_links set telegram_url = 'https://t.me/x', community = 'on', setup_done_at = now() where id = '${linkId}'`);
    const [l] = await rows("coach", `select telegram_url, community from care_links where id = '${linkId}'`);
    expect(l).toMatchObject({ telegram_url: "https://t.me/x", community: "on" });
  });
});

describe("registrazione", () => {
  // Database a parte: in PGlite "set session authorization" non si può annullare.
  let auth;
  beforeAll(async () => {
    auth = new PGlite();
    await auth.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
    for (const f of readdirSync("supabase/migrations").sort()) {
      await auth.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
    }
    await auth.query("insert into auth.users (id, email) values ($1, $2)", [ids.coach, email("coach")]);
    await auth.exec(`update profiles set role = 'professional' where id = '${ids.coach}';
      insert into invites (email, invited_by) values ('Invitato@test.local', '${ids.coach}');
      create role supabase_auth_admin;
      grant usage on schema auth to supabase_auth_admin;
      grant insert on auth.users to supabase_auth_admin;
      set session authorization supabase_auth_admin;`);
  });
  const signup = mail => auth.query("insert into auth.users (id, email) values (gen_random_uuid(), $1)", [mail]);

  it("senza invito la registrazione viene rifiutata", async () => {
    await expect(signup("nuovo@test.local")).rejects.toThrow(/invito_richiesto/);
  });

  it("con un invito valido passa (anche con maiuscole diverse)", async () => {
    await expect(signup("invitato@test.local")).resolves.toBeTruthy();
  });
});

describe("catalogo alimenti e studi", () => {
  const food = `'{"name":"Biscotti prova","category":"altro","state":"raw"}'::jsonb`;
  const vals = `'{"kcal":400,"protein_g":8,"carbs_g":70,"fat_g":10,"provenance":"manual"}'::jsonb`;

  it("chi non è seguito da nessuno non aggiunge alimenti né foto", async () => {
    await expect(rows("stranger", `select add_food(${food}, ${vals})`)).rejects.toThrow(/forbidden/);
    await expect(rows("stranger", `insert into storage.objects (bucket_id, name) values ('food-labels', '${ids.stranger}/a.jpg')`))
      .rejects.toThrow();
  });

  it("un atleta seguito aggiunge un alimento", async () => {
    const [r] = await rows("athlete", `select add_food(${food}, ${vals}) id`);
    expect(r.id).toBeTruthy();
  });

  it("solo il master crea uno studio", async () => {
    await expect(rows("coach", `insert into studios (name, created_by) values ('Studio X', '${ids.coach}')`)).rejects.toThrow();
    await rows("master", `insert into studios (name, created_by) values ('Studio M', '${ids.master}')`);
  });
});

describe("funzioni non esposte", () => {
  it("anon non chiama gym_owner e nessuno chiama le funzioni dei trigger", async () => {
    const r = await db.query(`select has_function_privilege('anon', 'public.gym_owner(uuid)', 'execute') a,
      has_function_privilege('authenticated', 'public.recipes_guard()', 'execute') b,
      has_function_privilege('authenticated', 'public.gym_owner(uuid)', 'execute') c`);
    expect(r.rows[0]).toEqual({ a: false, b: false, c: true });
  });

  it("ogni chiave esterna ha un indice", async () => {
    const r = await db.query(`select count(*)::int n from pg_constraint c join pg_namespace n on n.oid = c.connamespace and n.nspname = 'public'
      where c.contype = 'f' and not exists (select 1 from pg_index i where i.indrelid = c.conrelid
        and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey)`);
    expect(r.rows[0].n).toBe(0);
  });
});
