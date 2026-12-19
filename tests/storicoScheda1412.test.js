// Storico della scheda (Nave 14/12): ogni salvataggio del coach resta, con cosa è cambiato e quando.
// Più le correzioni dell'editor delle serie e le evacuazioni del settimanale dello stesso giorno.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { diffSnapshots, versionAt, withDiffs } from "../src/lib/programHistory.js";
import { normalizeConfig } from "../src/lib/checkinFields.js";

const ids = {
  coach: "00000000-0000-0000-0000-00000000000c",
  coach2: "00000000-0000-0000-0000-00000000000d",
  nutri: "00000000-0000-0000-0000-00000000000e",
  anna: "00000000-0000-0000-0000-0000000000a1",
  bruno: "00000000-0000-0000-0000-0000000000a2",
  master: "00000000-0000-0000-0000-0000000000ff",
};
const email = key => `${key}@test.local`;
let db, program, session;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${email(key)}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const fails = async (key, sql, params) => {
  let err = null;
  try { await rows(key, sql, params); } catch (e) { err = e; }
  return err;
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email(key), JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.coach2}', '${ids.nutri}');
    update profiles set is_master = true where id = '${ids.master}';`);
  await db.query(`insert into care_links (athlete_id, professional_id, modules) values ($1, $2, '{training,checkin}'), ($3, $4, '{training}'), ($1, $5, '{nutrition}')`,
    [ids.anna, ids.coach, ids.bruno, ids.coach2, ids.nutri]);
  [{ id: program }] = await rows("coach", `insert into programs (athlete_id, professional_id, name) values ('${ids.anna}', '${ids.coach}', 'Upper/Lower') returning id`);
  [{ id: session }] = await rows("coach", `insert into program_sessions (program_id, position, name) values ('${program}', 0, 'Upper 1') returning id`);
  await rows("coach", `insert into session_exercises (session_id, position, name, sets, reps, rir, rest_seconds, load)
    values ('${session}', 0, 'Seal-row', 2, '7-10', '1-1', 120, 'Carico fisso'), ('${session}', 1, 'Scott-curl', 2, '7-11', '0-0', 90, 'Carico fisso')`);
});

describe("storico della scheda nel database", () => {
  it("ogni salvataggio diverso è una versione; uno uguale no", async () => {
    expect(await rows("coach", `select save_program_version('${program}') as ok`)).toEqual([{ ok: true }]);
    expect(await rows("coach", `select save_program_version('${program}') as ok`)).toEqual([{ ok: false }]);
    await rows("coach", `update session_exercises set sets = 3, rir = '1-1-1' where session_id = '${session}' and position = 0`);
    expect(await rows("coach", `select save_program_version('${program}') as ok`)).toEqual([{ ok: true }]);
    const v = await rows("coach", `select snapshot, saved_by from program_versions where program_id = '${program}' order by saved_at, id`);
    expect(v).toHaveLength(2);
    expect(v[1].saved_by).toBe(ids.coach);
    expect(v[1].snapshot.sessions[0].exercises[0]).toMatchObject({ name: "Seal-row", sets: 3, rir: "1-1-1" });
  });

  it("lo vede il coach dell'allenamento e il master, non l'atleta, la nutrizionista o un altro coach", async () => {
    expect(await rows("coach", "select id from program_versions")).toHaveLength(2);
    expect(await rows("master", "select id from program_versions")).toHaveLength(2);
    for (const who of ["anna", "nutri", "coach2", "bruno"]) expect(await rows(who, "select id from program_versions")).toHaveLength(0);
  });

  it("nessuno lo scrive o lo cambia a mano, e solo il suo coach salva una versione", async () => {
    expect(await fails("coach", `insert into program_versions (program_id, athlete_id, snapshot) values ('${program}', '${ids.anna}', '{}')`)).toBeTruthy();
    expect(await fails("coach", "update program_versions set note = 'finta'")).toBeTruthy();
    expect(await fails("coach", "delete from program_versions")).toBeTruthy();
    expect(await rows("coach", "select id from program_versions where note = ''")).toHaveLength(2);
    expect(await fails("coach2", `select save_program_version('${program}')`)).toBeTruthy();
    expect(await fails("anna", `select save_program_version('${program}')`)).toBeTruthy();
    expect(await fails("nutri", `select save_program_version('${program}')`)).toBeTruthy();
  });
});

const ex = (id, name, extra = {}) => ({ id, name, sets: 2, reps: "7-10", rir: "1-1", tempo: "3-1-1-1", load: "Carico fisso", rest_seconds: 120, set_details: [], warmup_sets: 0, notes: "", film: "", group_label: null, ...extra });
const snap = exercises => ({ name: "Upper / Lower", notes: "", training_weekdays: [1, 2, 4, 6], rotation: null, sessions: [{ id: "s1", name: "Upper 1", notes: "", exercises }] });

describe("cosa è cambiato tra due versioni", () => {
  const before = snap([ex("a", "Scott-curl", { rir: "0-0", rest_seconds: 90 }), ex("b", "Seal-row"), ex("c", "Spinte 30°", { rest_seconds: 150 })]);
  const after = snap([ex("a", "Scott-curl", { sets: 3, rir: "0-0-0", rest_seconds: 90, warmup_sets: 2 }), ex("d", "Chest-supported-row", { sets: 3, rir: "1-1-1" }), ex("c", "Spinte 30°")]);
  const diff = diffSnapshots(before, after);
  const items = diff.sessions[0].items;
  it("un esercizio cambiato allo stesso posto è una sostituzione, con le differenze", () => {
    const r = items.find(i => i.kind === "replaced");
    expect(r).toMatchObject({ from: "Seal-row", to: "Chest-supported-row" });
    expect(r.changes.map(c => c.label)).toEqual(["Serie", "RIR"]);
  });
  it("serie, RIR, riscaldamento e recupero con prima e dopo", () => {
    const scott = items.find(i => i.name === "Scott-curl");
    expect(scott.changes).toEqual([
      { label: "Serie", from: "2", to: "3" }, { label: "RIR", from: "0-0", to: "0-0-0" }, { label: "Riscaldamento", from: "nessuno", to: "2 serie" },
    ]);
    expect(items.find(i => i.name === "Spinte 30°").changes).toEqual([{ label: "Recupero", from: "2 min 30 s", to: "2 min" }]);
  });
  it("righe di serie (back-off) confrontate per intero", () => {
    const b = snap([ex("l", "Leg-curl", { sets: 2, reps: "8-11", rir: "0-0" })]);
    const a = snap([ex("l", "Leg-curl", { sets: 3, set_details: [{ row: 0, reps: "7-10", rir: "0-0" }, { row: 0, reps: "7-10", rir: "0-0" }, { row: 1, reps: "12-15", rir: "0", approach: "Back-off carico" }] })]);
    const [c] = diffSnapshots(b, a).sessions[0].items[0].changes.filter(x => x.label === "Righe di serie");
    expect(c.to).toBe("2 × 7-10 RIR 0-0 TUT 3-1-1-1 + Back-off carico: 1 × 12-15 RIR 0 TUT 3-1-1-1");
  });
  it("aggiunte, tolte, ordine e prima versione", () => {
    const d = diffSnapshots(snap([ex("a", "A"), ex("b", "B")]), snap([ex("b", "B"), ex("a", "A"), ex("n", "Nuovo")]));
    expect(d.sessions[0].items.map(i => i.kind).sort()).toEqual(["added", "moved"]);
    expect(diffSnapshots(snap([ex("a", "A"), ex("b", "B")]), snap([ex("a", "A")])).sessions[0].items).toEqual([{ kind: "removed", name: "B", detail: "" }]);
    expect(diffSnapshots(null, before).first).toBe(true);
  });
  it("versione valida in un giorno (per le statistiche) e conteggio modifiche", () => {
    const vs = [{ id: 1, saved_at: "2026-12-07T07:00:00Z", snapshot: before }, { id: 2, saved_at: "2026-12-14T08:36:00Z", snapshot: after }];
    expect(versionAt(vs, "2026-12-10").id).toBe(1);
    expect(versionAt(vs, "2026-12-14").id).toBe(2);
    expect(versionAt(vs, "2026-12-01").id).toBe(1);
    expect(withDiffs(vs).map(v => v.count)).toEqual([0, 6]);
  });
});

describe("evacuazioni nel settimanale", () => {
  it("con la scala di Bristol resta solo lei, al posto delle volte al giorno", () => {
    const w = normalizeConfig({ evening: ["bristol"], weekly: [{ key: "weight", required: true }, { key: "bowel_frequency", required: false }] }).weekly;
    expect(w.map(x => x.key)).toEqual(["weight", "bristol", "day_notes"]);
    const both = normalizeConfig({ evening: ["bristol"], weekly: [{ key: "bowel_frequency" }, { key: "bristol", required: true }] }).weekly;
    expect(both[0]).toEqual({ key: "bristol", required: true });
    expect(both.filter(w => w.key === "bristol")).toHaveLength(1);
  });
  it("Nave 19/12: anche senza la scala resta solo Bristol, e le note dei giorni arrivano sempre nel settimanale", () => {
    expect(normalizeConfig({ evening: ["steps"], weekly: [{ key: "bowel_frequency" }] }).weekly.map(x => x.key)).toEqual(["bristol", "day_notes"]);
    const c = normalizeConfig({ morning: ["sleep_notes"], evening: ["bowel_frequency", "gut_notes", "gi_issues"], weekly: [{ key: "weight" }] });
    expect(c.evening).toEqual(["bristol", "gut_notes", "gi_issues", "day_notes"]);
    expect(c.weekly.map(w => w.key)).toEqual(["weight", "sleep_notes", "bristol", "gut_notes", "gi_issues", "day_notes"]);
    expect(c.weekly.filter(w => w.auto).every(w => w.required === false)).toBe(true);
  });
});
