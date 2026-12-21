// Le regole RLS riscritte il 22/12 per andare più veloci lasciano vedere e scrivere esattamente le stesse righe di prima.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

// Confronto solo intorno a queste tre: le migrazioni successive possono cambiare tabelle e permessi.
const MINE = ["20261222000100_regole_veloci.sql", "20261222000200_progetto_spostabile.sql", "20261222000300_registro_cron.sql"];
const id = n => `00000000-0000-0000-0000-0000000000${n}`;
const users = { coach: id("c1"), altroCoach: id("c2"), atleta: id("a1"), soloCibo: id("a2"), finito: id("a3"), estraneo: id("a4"), master: id("ff") };
const files = readdirSync("supabase/migrations").sort();
const run = (db, list) => list.reduce((p, f) => p.then(() => db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"))), Promise.resolve());

let db, before, after;

const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};

// Esito di un comando annullato subito dopo: righe toccate oppure codice d'errore.
const attempt = async (sql, params) => {
  await db.exec("begin");
  try { return (await db.query(sql, params)).affectedRows ?? 0; } catch (e) { return `errore ${e.code}`; } finally { await db.exec("rollback"); }
};

const snapshot = async () => {
  const tables = (await db.query(`select c.relname as t, (select attname from pg_attribute a where a.attrelid = c.oid and attnum > 0 and not attisdropped order by attnum limit 1) as col
    from pg_class c where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity and relname <> 'service_config' order by 1`)).rows;
  const all = {};
  for (const { t } of tables) all[t] = (await db.query(`select to_jsonb(x) as j from public.${t} x`)).rows.map(r => r.j);
  const out = {};
  for (const [name, uid] of Object.entries(users)) {
    await as(uid, async () => {
      for (const { t, col } of tables) {
        const key = `${name} ${t}`;
        try { out[`${key} legge`] = (await db.query(`select x::text as r from public.${t} x order by 1`)).rows.map(r => r.r); }
        catch (e) { out[`${key} legge`] = `errore ${e.code}`; }
        out[`${key} elimina`] = await attempt(`delete from public.${t}`);
        out[`${key} modifica`] = await attempt(`update public.${t} set ${col} = ${col}`);
        // La riga esiste già: se la regola la lascia passare l'errore è "doppione", altrimenti "vietato".
        const ins = {};
        for (const j of all[t].slice(0, 12)) {
          const r = await attempt(`insert into public.${t} select * from jsonb_populate_record(null::public.${t}, $1)`, [JSON.stringify(j)]);
          ins[r] = (ins[r] || 0) + 1;
        }
        out[`${key} inserisce`] = ins;
      }
    });
  }
  return { out, filled: Object.values(all).filter(r => r.length).length };
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  await run(db, files.filter(f => f < MINE[0]));
  for (const [k, uid] of Object.entries(users)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [uid, `${k}@test.local`, JSON.stringify({ full_name: k })]);
  }
  await db.exec(readFileSync("tests/fixtures/regoleVeloci.sql", "utf8"));
  before = await snapshot();
  await run(db, MINE);
  after = await snapshot();
  await run(db, files.filter(f => f > MINE[2]));
}, 240_000);

describe("regole RLS veloci", () => {
  it("ognuno legge, inserisce, modifica ed elimina le stesse righe di prima", () => {
    expect(before.filled).toBeGreaterThan(25);
    for (const key of Object.keys(before.out)) expect([key, after.out[key]]).toEqual([key, before.out[key]]);
  });

  it("il confronto distingue davvero i ruoli", () => {
    const n = k => before.out[k].length;
    expect(n("coach set_logs legge")).toBeGreaterThan(0);
    expect(n("coach set_logs legge")).toBeLessThan(n("master set_logs legge"));
    expect(n("altroCoach set_logs legge")).toBeGreaterThan(0);
    expect(n("estraneo set_logs legge")).toBe(0);
    expect(n("finito messages legge")).toBeGreaterThan(0);
  });

  it("un coach di un altro studio non trova nulla di un atleta che non segue", () => {
    const seen = Object.entries(after.out).filter(([k, v]) => k.startsWith("altroCoach ") && Array.isArray(v) && v.some(r => r.includes(users.soloCibo)));
    expect(seen.map(([k]) => k)).toEqual([]);
    expect(after.out["coach meal_logs legge"].some(r => r.includes(users.soloCibo))).toBe(true);
  });

  it("nessuna regola ricalcola chi sei a ogni riga: serve (select auth.uid()) e (select public.is_master())", async () => {
    const { rows } = await db.query(`select tablename || '.' || policyname as p from pg_policies where schemaname = 'public'
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(?<!SELECT )(auth\\.uid|(?<!\\w)is_master)\\(\\)'`);
    expect(rows.map(r => r.p)).toEqual([]);
  });

  it("le impostazioni interne e la chiamata alle functions sono chiuse a tutti gli utenti", async () => {
    await as(users.master, async () => {
      await expect(db.query("select * from service_config")).rejects.toThrow(/permission denied/);
      await expect(db.query("select call_edge_function('avvisi')")).rejects.toThrow(/permission denied/);
    });
  });

  it("gli elenchi seguono la persona che chiede", async () => {
    const list = (uid, arg) => as(uid, async () => (await db.query(`select my_athletes(${arg}) as a order by 1`)).rows.map(r => r.a));
    expect(await list(users.coach, "'training'")).toEqual([users.atleta]);
    expect(await list(users.coach, "'nutrition'")).toEqual([users.atleta, users.soloCibo]);
    expect(await list(users.coach, "")).toEqual([users.atleta, users.soloCibo]);
    expect(await list(users.atleta, "")).toEqual([]);
    await db.exec("set role anon");
    await expect(db.query("select my_athletes()")).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
  });
});
