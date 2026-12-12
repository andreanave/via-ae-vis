// Nave 11/12: la scheda ricorda quando ha cambiato esercizi; serie e carichi non contano.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  other: "00000000-0000-0000-0000-00000000000f",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${key}@test.local', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const changedAt = async id => (await db.query("select exercises_changed_at as t from programs where id = $1", [id])).rows[0].t;
const setOld = id => db.query("update programs set exercises_changed_at = '2026-10-01T10:00:00Z' where id = $1", [id]);
const OLD = new Date("2026-10-01T10:00:00Z").getTime();
let programId, sessionId, exId;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.other}');
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['training']);`);
  const [p] = await rows("coach", `insert into programs (athlete_id, professional_id, name) values ('${ids.athlete}', '${ids.coach}', 'Upper/Lower') returning id`);
  programId = p.id;
  const [s] = await rows("coach", "insert into program_sessions (program_id, position, name) values ($1, 0, 'Upper') returning id", [programId]);
  sessionId = s.id;
  const [e] = await rows("coach", "insert into session_exercises (session_id, position, name) values ($1, 0, 'Panca piana') returning id", [sessionId]);
  exId = e.id;
  await rows("coach", "select activate_program($1)", [programId]);
});

describe("da quanto la scheda non cambia esercizi", () => {
  it("serie, ripetizioni, carichi e ordine non contano", async () => {
    await setOld(programId);
    await rows("coach", "update session_exercises set sets = 4, reps = '6-8', load = '80 kg', position = 0, name = 'panca piana ' where id = $1", [exId]);
    expect(new Date(await changedAt(programId)).getTime()).toBe(OLD);
  });

  it("un esercizio sostituito, aggiunto o tolto sì", async () => {
    await setOld(programId);
    await rows("coach", "update session_exercises set name = 'Panca inclinata' where id = $1", [exId]);
    expect(new Date(await changedAt(programId)).getTime()).toBeGreaterThan(OLD);

    await setOld(programId);
    const [e2] = await rows("coach", "insert into session_exercises (session_id, position, name) values ($1, 1, 'Rematore') returning id", [sessionId]);
    expect(new Date(await changedAt(programId)).getTime()).toBeGreaterThan(OLD);

    await setOld(programId);
    await rows("coach", "delete from session_exercises where id = $1", [e2.id]);
    expect(new Date(await changedAt(programId)).getTime()).toBeGreaterThan(OLD);
  });

  it("una copia attivata con gli stessi esercizi tiene la data della precedente, una diversa riparte", async () => {
    await setOld(programId);
    const [c] = await rows("coach", `insert into programs (athlete_id, professional_id, name) values ('${ids.athlete}', '${ids.coach}', 'Copia') returning id`);
    const [cs] = await rows("coach", "insert into program_sessions (program_id, position, name) values ($1, 0, 'Upper') returning id", [c.id]);
    await rows("coach", "insert into session_exercises (session_id, position, name, sets) values ($1, 0, 'Panca inclinata', 5)", [cs.id]);
    await rows("coach", "select activate_program($1)", [c.id]);
    expect(new Date(await changedAt(c.id)).getTime()).toBe(OLD);

    const [d] = await rows("coach", `insert into programs (athlete_id, professional_id, name) values ('${ids.athlete}', '${ids.coach}', 'Nuovo blocco') returning id`);
    const [ds] = await rows("coach", "insert into program_sessions (program_id, position, name) values ($1, 0, 'Upper') returning id", [d.id]);
    await rows("coach", "insert into session_exercises (session_id, position, name) values ($1, 0, 'Dip')", [ds.id]);
    await db.query("update programs set exercises_changed_at = '2026-11-01T10:00:00Z' where id = $1", [d.id]);
    await rows("coach", "select activate_program($1)", [d.id]);
    expect(new Date(await changedAt(d.id)).getTime()).toBeGreaterThan(new Date("2026-12-01").getTime());
  });

  it("l'atleta legge la data della sua scheda attiva, un altro coach niente", async () => {
    const mine = await rows("athlete", "select exercises_changed_at from programs where athlete_id = $1 and status = 'active'", [ids.athlete]);
    expect(mine).toHaveLength(1);
    expect(await rows("other", "select id from programs where athlete_id = $1", [ids.athlete])).toHaveLength(0);
    await expect(rows("coach", "select public.program_exercise_keys($1)", [programId])).rejects.toThrow();
  });
});
