// Nave 19/12: segni colorati e note del coach sugli storici di allenamento, e allenamento bonus.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  nutri: "00000000-0000-0000-0000-00000000000d",
  other: "00000000-0000-0000-0000-00000000000f",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${key}@test.local', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const fails = async (key, sql, params) => { let err = null; try { await rows(key, sql, params); } catch (e) { err = e; } return err; };
const SET = "set:11111111-1111-4111-8111-111111111111";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.nutri}', '${ids.other}');
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['training']);
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.nutri}', array['nutrition']);`);
}, 30000);

describe("segni del coach sugli storici", () => {
  it("il coach dell'allenamento segna e scrive note; gli altri no", async () => {
    await rows("coach", "insert into coach_marks (athlete_id, target, color, note) values ($1, $2, 'up', 'Primo 100 kg!')", [ids.athlete, SET]);
    expect(await rows("coach", "select color, note, shared from coach_marks")).toEqual([{ color: "up", note: "Primo 100 kg!", shared: false }]);
    expect(await fails("nutri", "insert into coach_marks (athlete_id, target, color) values ($1, 'workout:abc', 'down')", [ids.athlete])).not.toBeNull();
    expect(await fails("other", "insert into coach_marks (athlete_id, target, color) values ($1, 'workout:abc', 'down')", [ids.athlete])).not.toBeNull();
    expect(await rows("nutri", "select * from coach_marks")).toEqual([]);
    expect(await rows("other", "select * from coach_marks")).toEqual([]);
  });
  it("non si può scrivere a nome di un altro coach", async () => {
    expect(await fails("coach", "insert into coach_marks (coach_id, athlete_id, target) values ($1, $2, 'workout:x1')", [ids.other, ids.athlete])).not.toBeNull();
  });
  it("l'atleta vede solo i segni condivisi e non li cambia", async () => {
    expect(await rows("athlete", "select * from coach_marks")).toEqual([]);
    await rows("coach", "update coach_marks set shared = true where target = $1", [SET]);
    expect((await rows("athlete", "select note from coach_marks")).map(r => r.note)).toEqual(["Primo 100 kg!"]);
    await rows("athlete", "update coach_marks set note = 'cambiata'");
    await rows("athlete", "delete from coach_marks");
    expect((await rows("coach", "select note from coach_marks")).map(r => r.note)).toEqual(["Primo 100 kg!"]);
  });
  it("bersaglio non valido rifiutato", async () => {
    expect(await fails("coach", "insert into coach_marks (athlete_id, target) values ($1, 'drop table')", [ids.athlete])).not.toBeNull();
  });
});

describe("allenamento bonus", () => {
  it("la seduta ha la colonna bonus, falsa se non detto", async () => {
    await rows("athlete", "insert into workout_logs (id, athlete_id, session_name, performed_on, bonus) values ('22222222-2222-4222-8222-222222222222', $1, 'Allenamento bonus', '2026-12-19', true)", [ids.athlete]);
    await rows("athlete", "insert into workout_logs (id, athlete_id, session_name, performed_on) values ('33333333-3333-4333-8333-333333333333', $1, 'Upper', '2026-12-18')", [ids.athlete]);
    expect((await rows("coach", "select bonus from workout_logs order by performed_on")).map(r => r.bonus)).toEqual([false, true]);
  });
});

describe("allergie a frutta e verdura fresca (Nave 19/12)", () => {
  it("il coach dell'alimentazione le può segnare, codici inventati no", async () => {
    await rows("nutri", "insert into athlete_diet_notes (athlete_id, allergens, updated_by) values ($1, array['frutta_fresca','verdura_fresca'], $2)", [ids.athlete, ids.nutri]);
    expect(await rows("athlete", "select allergens from athlete_diet_notes")).toEqual([{ allergens: ["frutta_fresca", "verdura_fresca"] }]);
    expect(await fails("nutri", "update athlete_diet_notes set allergens = array['funghi'] where athlete_id = $1", [ids.athlete])).not.toBeNull();
  });
});

describe("modifica rapida della dieta (Nave 19/12)", () => {
  it("la nuova versione attivata segna sui grafici cosa è cambiato", async () => {
    const [{ id }] = await rows("nutri", `insert into nutrition_plans (athlete_id, created_by, version, valid_from, content)
      values ($1, $2, 1, '2026-12-19', '{"editNote":"Integrazione cambiata","dayTypes":[]}'::jsonb) returning id`, [ids.athlete, ids.nutri]);
    await rows("nutri", "select activate_nutrition_plan($1)", [id]);
    expect(await rows("athlete", "select title, area from plan_changes where ref_id = $1", [id])).toEqual([{ title: "Integrazione cambiata", area: "nutrition" }]);
  });
});
