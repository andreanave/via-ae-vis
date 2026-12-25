// Catalogo esercizi (Nave 24/12): chi usa ogni esercizio, unione dei doppioni, archivio, figura per ogni gruppo.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { AREAS, activeOnly, duplicatePairs, filterExercises, missingInfo, pairKey, usageMap } from "../src/lib/exerciseCatalog.js";
import { matchExercise } from "../src/lib/programImport.js";

describe("elenco", () => {
  const named = (...n) => n.map((name, i) => ({ id: String(i), name }));
  it("doppione = stesso nome scritto in altro modo; una variante non lo è", () => {
    expect(duplicatePairs(named("Affondi camminati", "Affondi in camminata"))).toHaveLength(1);
    expect(duplicatePairs(named("Lat pulldown", "Lat pull-down"))).toHaveLength(1);
    expect(duplicatePairs(named("Chest-press machine", "Chest press"))).toHaveLength(1);
    expect(duplicatePairs(named("Alzate a Y ai cavi doppi", "Alzate a Y su panca ai cavi doppi", "Alzate laterali ai cavi doppi"))).toEqual([]);
    expect(duplicatePairs(named("Spinte su panca 15° con manubri", "Spinte su panca 30° con manubri", "Spinte su panca con manubri"))).toEqual([]);
    expect(duplicatePairs(named("Stacchi con bilanciere", "Stacchi con manubri", "Chest-press machine", "Chest-press machine presa prona"))).toEqual([]);
  });
  it("la coppia segnata come diversa non torna", () => {
    const l = named("Affondi camminati", "Affondi in camminata");
    expect(duplicatePairs(l, [pairKey(l[1], l[0])])).toEqual([]);
  });
  it("cosa manca e i filtri per completare", () => {
    const l = [{ id: "a", name: "A", video_url: "https://x.it/v", instructions: "ok", muscle_group: "Dorsali" }, { id: "b", name: "B", instructions: " " }];
    expect(missingInfo(l[0])).toEqual([]);
    expect(missingInfo(l[1])).toEqual(["video", "istruzioni", "gruppo muscolare"]);
    for (const video of ["no", "istruzioni", "gruppo"]) expect(filterExercises(l, { video }).map(x => x.id)).toEqual(["b"]);
    expect(filterExercises(l, { video: "si" }).map(x => x.id)).toEqual(["a"]);
  });
  it("un archiviato non si propone né si abbina a una scheda letta", () => {
    const l = [{ id: "a", name: "Hack squat", archived_at: "2026-12-25" }];
    expect(activeOnly(l)).toEqual([]);
    expect(matchExercise("Hack squat", l)).toBeNull();
  });
  it("uso: una voce per atleta con tutte le sue sedute", () => {
    const m = usageMap([{ exercise_id: "e", programs: 2, athletes: [
      { athlete_id: "1", name: "Pino", session: "Upper", sets: 4, reps: "6-8" }, { athlete_id: "1", name: "Pino", session: "Pull", sets: 3, reps: "" }] }]);
    expect(m.get("e")).toEqual({ programs: 2, athletes: [{ id: "1", name: "Pino", where: ["Upper · 4×6-8", "Pull · 3 serie"] }] });
  });
  it("ogni gruppo muscolare ha il suo disegno", () => {
    const src = readFileSync("src/ui/MuscleFigure.jsx", "utf8");
    for (const g of AREAS.flatMap(a => a.groups)) expect(src).toMatch(new RegExp(`"?${g}"?: "M`));
  });
});

describe("database", () => {
  const ids = { athlete: "00000000-0000-0000-0000-0000000000a1", gone: "00000000-0000-0000-0000-0000000000a2", coach: "00000000-0000-0000-0000-0000000000c1", other: "00000000-0000-0000-0000-0000000000f1", master: "00000000-0000-0000-0000-0000000000ff" };
  let db, keep, dup, foreign;
  const as = async (key, sql) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
    try { return (await db.query(sql)).rows; } finally { await db.exec("reset role;"); }
  };
  const one = async sql => (await db.query(sql)).rows[0];
  const P = "00000000-0000-0000-0000-00000000b001", P2 = "00000000-0000-0000-0000-00000000b002", S = "00000000-0000-0000-0000-00000000d001", S2 = "00000000-0000-0000-0000-00000000d002";

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
    for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
    for (const [key, id] of Object.entries(ids)) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
    await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.other}');
      update profiles set is_master = true where id = '${ids.master}';
      insert into care_links (athlete_id, professional_id, modules, status) values ('${ids.athlete}', '${ids.coach}', array['training'], 'active'), ('${ids.gone}', '${ids.coach}', array['training'], 'ended');`);
    [{ id: keep }] = await as("coach", `insert into exercises (owner_id, name, muscle_group) values ('${ids.coach}', 'Affondi in camminata', 'Quadricipiti') returning id`);
    [{ id: dup }] = await as("coach", `insert into exercises (owner_id, name, instructions, video_url) values ('${ids.coach}', 'Affondi camminati', 'Passo lungo', 'https://youtu.be/x') returning id`);
    [{ id: foreign }] = await as("other", `insert into exercises (owner_id, name) values ('${ids.other}', 'Squat') returning id`);
    await db.exec(`insert into programs (id, athlete_id, professional_id, name, status) values ('${P}', '${ids.athlete}', '${ids.coach}', 'A', 'active'), ('${P2}', '${ids.gone}', '${ids.coach}', 'B', 'active');
      insert into program_sessions (id, program_id, position, name) values ('${S}', '${P}', 0, 'Lower'), ('${S2}', '${P2}', 0, 'Lower');
      insert into session_exercises (session_id, position, exercise_id, name, sets, reps) values ('${S}', 0, '${dup}', 'Affondi camminati', 3, '10'), ('${S2}', 0, '${dup}', 'Affondi camminati', 3, '10');
      insert into machine_settings (athlete_id, exercise_key, body, updated_by) values ('${ids.athlete}', '${dup}', 'Manubri da 12', '${ids.athlete}');`);
    await as("coach", `select save_program_version('${P}')`);
    await db.exec(`update programs set exercises_changed_at = '2026-11-01'; delete from plan_changes;`);
  });

  it("uso: il coach vede solo gli atleti che segue; un altro coach e l'atleta niente; il master legge", async () => {
    const [r] = await as("coach", `select * from exercise_usage('${ids.coach}')`);
    expect(r.exercise_id).toBe(dup);
    expect(r.programs).toBe(2);
    expect(r.athletes).toEqual([{ athlete_id: ids.athlete, name: "athlete", session: "Lower", sets: 3, reps: "10" }]);
    expect(await as("other", `select * from exercise_usage('${ids.coach}')`)).toEqual([]);
    expect(await as("athlete", `select * from exercise_usage('${ids.coach}')`)).toEqual([]);
    expect(await as("master", `select * from exercise_usage('${ids.coach}')`)).toHaveLength(1);
  });

  it("nessuno unisce o archivia esercizi di altri", async () => {
    await expect(as("other", `select merge_exercises('${keep}', '${dup}')`)).rejects.toThrow();
    await expect(as("athlete", `select merge_exercises('${keep}', '${dup}')`)).rejects.toThrow();
    await expect(as("coach", `select merge_exercises('${keep}', '${foreign}')`)).rejects.toThrow();
    await expect(as("coach", `select merge_exercises('${keep}', '${keep}')`)).rejects.toThrow();
    expect(await as("other", `update exercises set archived_at = now() where id = '${keep}' returning id`)).toEqual([]);
  });

  it("unendo restano nome nella scheda, età della scheda e regolazioni; il doppione va in archivio", async () => {
    await as("coach", `select merge_exercises('${keep}', '${dup}')`);
    expect((await db.query("select distinct exercise_id, name from session_exercises")).rows).toEqual([{ exercise_id: keep, name: "Affondi camminati" }]);
    expect(await one(`select video_url, instructions, muscle_group, archived_at from exercises where id = '${keep}'`)).toEqual({ video_url: "https://youtu.be/x", instructions: "Passo lungo", muscle_group: "Quadricipiti", archived_at: null });
    expect((await one(`select archived_at from exercises where id = '${dup}'`)).archived_at).not.toBeNull();
    expect((await db.query(`select body from machine_settings where athlete_id = '${ids.athlete}' order by exercise_key`)).rows.map(r => r.body)).toEqual(["Manubri da 12", "Manubri da 12"]);
    expect((await one(`select exercises_changed_at::date::text d from programs where id = '${P}'`)).d).toBe("2026-11-01");
    expect((await one("select count(*)::int n from plan_changes")).n).toBe(0);
    // Il salvataggio dopo non crea una versione senza differenze.
    expect((await as("coach", `select save_program_version('${P}') s`))[0].s).toBe(false);
  });

  it("dopo l'unione un cambio vero di esercizio si registra come prima", async () => {
    await db.exec(`update session_exercises set exercise_id = null, name = 'Squat' where session_id = '${S}'`);
    expect((await one(`select exercises_changed_at > now() - interval '1 hour' r from programs where id = '${P}'`)).r).toBe(true);
    expect((await one("select count(*)::int n from plan_changes")).n).toBe(1);
  });
});
