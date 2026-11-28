// Salvataggi sulle tabelle in cui l'atleta o il coach possono aggiornare solo alcune colonne.
// Bug del 28/11: "Ho fatto il pasto", intolleranze e testo dell'Andamento davano "permission denied"
// perché l'upsert chiede il permesso di UPDATE anche sulle colonne della chiave.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { saveRow } from "../src/lib/saveRow.js";

// Client finto: registra le chiamate e risponde con i risultati preparati, in ordine.
const fakeClient = replies => {
  const calls = [];
  const chain = (op, payload) => {
    const call = { op, payload, filters: {} };
    calls.push(call);
    const q = {
      eq: (k, v) => { call.filters[k] = v; return q; },
      select: () => q,
      single: () => q,
      then: (res, rej) => Promise.resolve(replies.shift()).then(res, rej),
    };
    return q;
  };
  return { calls, from: table => ({ update: v => chain(`update ${table}`, v), insert: v => chain(`insert ${table}`, v) }) };
};

describe("saveRow", () => {
  it("aggiorna la riga se c'è, senza inserire", async () => {
    const c = fakeClient([{ data: [{ id: 1, note: "x" }], error: null }]);
    expect(await saveRow(c, "meal_logs", { athlete_id: "a", day: "d" }, { note: "x" })).toEqual({ id: 1, note: "x" });
    expect(c.calls.map(x => x.op)).toEqual(["update meal_logs"]);
    expect(c.calls[0].payload).toEqual({ note: "x" });
    expect(c.calls[0].filters).toEqual({ athlete_id: "a", day: "d" });
  });
  it("la crea se manca, con chiave e colonne solo da inserire", async () => {
    const c = fakeClient([{ data: [], error: null }, { data: { id: 2 }, error: null }]);
    expect(await saveRow(c, "meal_logs", { athlete_id: "a" }, { note: "y" }, { insertOnly: { created_by: "a" } })).toEqual({ id: 2 });
    expect(c.calls[1]).toMatchObject({ op: "insert meal_logs", payload: { athlete_id: "a", created_by: "a", note: "y" } });
  });
  it("se un altro dispositivo l'ha appena creata, la aggiorna", async () => {
    const c = fakeClient([{ data: [], error: null }, { data: null, error: { code: "23505" } }, { data: [{ id: 3 }], error: null }]);
    expect(await saveRow(c, "t", { id: 3 }, { a: 1 })).toEqual({ id: 3 });
    expect(c.calls.map(x => x.op)).toEqual(["update t", "insert t", "update t"]);
  });
  it("propaga gli altri errori", async () => {
    const c = fakeClient([{ data: null, error: { code: "42501", message: "permission denied" } }]);
    await expect(saveRow(c, "t", { id: 1 }, { a: 1 })).rejects.toMatchObject({ code: "42501" });
  });
});

let db;
const athlete = "00000000-0000-0000-0000-0000000000a1";
beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'a@test.local', '{}')", [athlete]);
});

const srcFiles = dir => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? srcFiles(p) : /\.(jsx?|ts)$/.test(f) ? [p] : [];
});

describe("tabelle con UPDATE solo su alcune colonne", () => {
  it("l'app non ci fa mai upsert", async () => {
    const { rows } = await db.query(`select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not has_table_privilege('authenticated', c.oid, 'UPDATE')
        and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
          and has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE'))`);
    const limited = rows.map(r => r.t);
    expect(limited).toEqual(expect.arrayContaining(["meal_logs", "athlete_diet_notes", "progress_notes"]));
    const offenders = [];
    for (const file of srcFiles("src")) {
      const code = readFileSync(file, "utf8");
      for (const t of limited) {
        if (new RegExp(`from\\(["'\`]${t}["'\`]\\)\\s*\\.upsert\\(`).test(code)) offenders.push(`${file}: ${t}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("su meal_logs l'upsert è rifiutato, aggiorna e inserisci funzionano", async () => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${athlete}', false);`);
    try {
      await expect(db.query(`insert into meal_logs (athlete_id, day, kind, item_key, item_name) values ($1, current_date, 'meal', 'k', 'P')
        on conflict (athlete_id, day, kind, item_key) do update set athlete_id = excluded.athlete_id, item_name = excluded.item_name`, [athlete]))
        .rejects.toThrow(/permission denied/);
      const upd = await db.query(`update meal_logs set note = 'x' where athlete_id = $1 and day = current_date and kind = 'meal' and item_key = 'k' returning id`, [athlete]);
      expect(upd.rows).toHaveLength(0);
      await db.query(`insert into meal_logs (athlete_id, day, kind, item_key, item_name, created_by) values ($1, current_date, 'meal', 'k', 'P', $1)`, [athlete]);
      const again = await db.query(`update meal_logs set status = 'skipped', note = 'x', choices = '{}', choice_names = '{}', item_name = 'P', plan_id = null, updated_at = now()
        where athlete_id = $1 and day = current_date and kind = 'meal' and item_key = 'k' returning status`, [athlete]);
      expect(again.rows).toEqual([{ status: "skipped" }]);
    } finally { await db.exec("reset role;"); }
  });
});
