// Il master interviene al posto di un coach o di un atleta (Nave 25/12): permessi della persona, registro e cose che restano sue.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ACT_ERROR, AS_SELF, actHeaders, guardClient, setActAs } from "../src/lib/supabase.js";
import { enqueue, flushOutbox } from "../src/lib/outbox.js";
import { SUPABASE_URL } from "../src/config/supabase.js";
import { logText } from "../src/lib/masterConsole.js";

const id = n => `00000000-0000-0000-0000-0000000000${n}`;
const ids = { master: id("aa"), coach: id("c1"), altro: id("c2"), atleta: id("a1"), estraneo: id("a2") };
let db;
const all = async (sql, args) => (await db.query(sql, args)).rows;
// Una richiesta come la fa PostgREST: transazione, ruolo, intestazioni, check_request e poi il comando.
const request = async (who, as, sql, { method = "POST", path = "/daily_entries", aal = "aal1", role = "authenticated", readOnly = false } = {}) => {
  await db.exec(readOnly ? "begin read only" : "begin");
  try {
    const set = (k, v) => db.query("select set_config($1, $2, true)", [k, v]);
    const sub = ids[who] || "";
    await set("request.jwt.claim.sub", sub);
    await set("request.jwt.claims", JSON.stringify(sub ? { sub, aal, email: "x@test.local" } : {}));
    await set("request.headers", JSON.stringify(as ? { "x-act-as": ids[as] || as } : {}));
    await set("request.method", method); await set("request.path", path);
    await db.exec(`set local role ${role}`);
    await db.query("select check_request()");
    const rows = sql ? await all(sql) : [];
    await db.exec("commit");
    return rows;
  } catch (e) { await db.exec("rollback"); throw e; }
};
const log = () => all("select target_id, target_name, detail from master_log where action = 'act' order by id");
const entry = who => `insert into daily_entries (athlete_id, day, moment, values, status) values ('${ids[who]}', current_date, 'morning', '{}', 'done')
  on conflict (athlete_id, day, moment) do update set status = 'done' returning athlete_id`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  await db.exec("create table if not exists auth.mfa_factors (user_id uuid, status text)");
  // Come sul progetto vero: il gettone si legge dalle claims della richiesta.
  await db.exec("create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$");
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [k, v] of Object.entries(ids)) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [v, `${k}@test.local`, JSON.stringify({ full_name: k })]);
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.master}', '${ids.coach}', '${ids.altro}');
    update profiles set is_master = true where id = '${ids.master}';
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.atleta}', '${ids.coach}', array['training','nutrition','checkin']);`);
});

describe("il master al posto di un altro", () => {
  it("scrive con i permessi della persona e la modifica resta nel registro, contata", async () => {
    await expect(request("master", null, entry("atleta"))).rejects.toThrow(/row-level security/); // senza intestazione no
    expect(await request("master", "atleta", "select auth.uid() u, is_master() m", { method: "GET", readOnly: true })).toEqual([{ u: ids.atleta, m: false }]);
    expect(await log()).toHaveLength(0); // le letture non si registrano
    for (let i = 0; i < 2; i++) expect(await request("master", "atleta", entry("atleta"))).toHaveLength(1);
    expect(await log()).toEqual([{ target_id: ids.atleta, target_name: "atleta", detail: { items: { daily_entries: 2 } } }]);
    await request("master", "atleta", null, { method: "DELETE" });
    expect((await log())[0].detail).toEqual({ items: { daily_entries: 2, "-daily_entries": 1 } });
    // La richiesta dopo torna del master.
    expect((await request("master", null, "select is_master() m", { method: "GET" }))[0].m).toBe(true);
  });

  it("non ottiene niente di più di quello che può la persona, e un errore non lascia righe nel registro", async () => {
    const before = await log();
    await expect(request("master", "atleta", entry("estraneo"))).rejects.toThrow(/row-level security/);
    await expect(request("master", "atleta", "select * from master_people()", { path: "/rpc/master_people" })).rejects.toThrow(/forbidden/);
    expect(await log()).toEqual(before);
    expect(await request("master", "altro", `select id from care_links where athlete_id = '${ids.atleta}'`, { method: "GET", readOnly: true })).toHaveLength(0);
    expect(await request("master", "coach", `update care_links set modules = array['training'] where athlete_id = '${ids.atleta}' returning modules`, { method: "PATCH", path: "/care_links" })).toHaveLength(1);
  });

  it("chi non è il master non può farlo, nemmeno verso un suo atleta, e mai su un master", async () => {
    for (const who of ["coach", "atleta"]) await expect(request(who, who === "coach" ? "atleta" : "coach", "select 1", { method: "GET" })).rejects.toThrow(/forbidden/);
    await expect(request("master", "master", "select 1")).rejects.toThrow(/master_locked/);
    await expect(request("master", id("ff"), "select 1")).rejects.toThrow(/person_not_found/);
    expect(await request("", "atleta", "select auth.uid() u", { role: "anon", method: "GET" })).toEqual([{ u: null }]);
    for (const f of [`act_as('${ids.atleta}')`, `act_log('${ids.atleta}', 'x', 'y')`]) await expect(request("coach", null, `select ${f}`)).rejects.toThrow(/permission denied/);
  });

  it("consensi, accesso, dispositivi e messaggi restano della persona", async () => {
    for (const path of ["/ai_consents", "/rest/v1/messages", "/athlete_intakes", "/rpc/push_subscribe", "/rpc/send_announcement", "/rpc/telegram_pair_code", "/rpc/claim_account", "/rpc/solo_start", "/rpc/go_solo", "/rpc/leave_coach", "/rpc/accept_solo_invite", "/notifications"]) {
      await expect(request("master", "atleta", null, { path }), path).rejects.toThrow(/act_personal/);
    }
    // Un messaggio sbagliato si può togliere, non scrivere.
    await request("master", "atleta", null, { path: "/rpc/delete_message" });
    for (const path of ["/programs", "/nutrition_plans", "/set_logs", "/rpc/activate_program", "/care_links"]) await request("master", "coach", null, { path });
  });

  it("chi usa l'app da solo resta chiuso finché non dà il permesso", async () => {
    await db.exec(`insert into solo_athletes (athlete_id, active, modules, consent_version) values ('${ids.estraneo}', true, array['training'], 'test')`);
    const read = () => request("master", "estraneo", "select auth.uid() u", { method: "GET", readOnly: true });
    await expect(read()).rejects.toThrow(/solo_private/);
    await expect(request("master", "estraneo", entry("estraneo"))).rejects.toThrow(/solo_private/);
    await db.exec(`update solo_athletes set support_until = now() + interval '1 day' where athlete_id = '${ids.estraneo}'`);
    expect(await read()).toEqual([{ u: ids.estraneo }]);
  });

  it("vale solo con il codice dal telefono del master, se attivo; quello della persona non serve", async () => {
    await db.exec(`insert into auth.mfa_factors (user_id, status) values ('${ids.master}', 'verified'), ('${ids.coach}', 'verified')`);
    await expect(request("master", "coach", "select 1")).rejects.toThrow(/mfa_required/);
    expect(await request("master", "coach", "select 1 from my_athletes()", { aal: "aal2", method: "GET" })).toHaveLength(1);
    await db.exec("delete from auth.mfa_factors");
  });
});

describe("nell'app", () => {
  it("la persona viaggia solo sulle richieste al database, e mai su quelle che riguardano chi è entrato", async () => {
    const url = `${SUPABASE_URL}/rest/v1/programs`;
    expect(actHeaders(url, {}).has("x-act-as")).toBe(false);
    setActAs(ids.atleta);
    try {
      expect(actHeaders(url, { apikey: "k" }).get("x-act-as")).toBe(ids.atleta);
      expect([...actHeaders(url, { [AS_SELF]: "1" }).keys()]).toEqual([]);
      expect(actHeaders(`${SUPABASE_URL}/auth/v1/user`, {}).has("x-act-as")).toBe(false);
      expect(actHeaders("https://altro.example/rest/v1/x", {}).has("x-act-as")).toBe(false);
      const c = guardClient({ from: () => ({ insert: () => "ok" }), rpc: () => "ok", storage: { from: () => ({ upload: async () => "ok" }) }, functions: { invoke: async () => "ok" } });
      expect(c.from("x").insert()).toBe("ok");
      expect((await c.storage.from("b").upload()).error).toBe(ACT_ERROR);
      expect((await c.functions.invoke("ai-read")).error).toBe(ACT_ERROR);
      const store = { getItem: () => null, setItem: () => { throw new Error("no"); } };
      expect(enqueue({ key: "k" }, store)).toBe(false);
      expect(await flushOutbox({}, store)).toBe(0);
    } finally { setActAs(null); }
  });

  it("il registro lo dice in parole", () => {
    expect(logText({ action: "act", target_name: "Ada", detail: { items: { programs: 1, session_exercises: 3, set_logs: 1 } } })).toBe("Al posto di Ada: modifiche a scheda, sedute");
    expect(logText({ action: "act", target_name: "Ada", detail: { items: { profiles: 1, "-meal_logs": 2 } } })).toBe("Al posto di Ada: modifiche a profilo; eliminazioni in pasti e cucina");
  });
});
