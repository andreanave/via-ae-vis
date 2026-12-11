// Comunicati del coach a tutti i suoi atleti e registro dei cambi di scheda/dieta (Nave 11/12).
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  coach: "00000000-0000-0000-0000-00000000000c",
  coach2: "00000000-0000-0000-0000-00000000000d",
  nutri: "00000000-0000-0000-0000-00000000000e",
  anna: "00000000-0000-0000-0000-0000000000a1",
  bruno: "00000000-0000-0000-0000-0000000000a2",
  carla: "00000000-0000-0000-0000-0000000000a3",
  esterno: "00000000-0000-0000-0000-0000000000a5",
  master: "00000000-0000-0000-0000-0000000000ff",
};
const email = key => `${key}@test.local`;
let db;
const L = {};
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
const link = async (athlete, coach, modules = ["training", "nutrition", "checkin"]) => {
  const [{ id }] = (await db.query(`insert into care_links (athlete_id, professional_id, modules) values ($1, $2, $3) returning id`,
    [ids[athlete], ids[coach], modules])).rows;
  return id;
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
  L.anna = await link("anna", "coach");
  L.bruno = await link("bruno", "coach");
  L.carla = await link("carla", "coach");
  L.esterno = await link("esterno", "coach2");
  L.annaNutri = await link("anna", "nutri", ["nutrition"]);
});

describe("comunicati", () => {
  it("il coach manda un comunicato: arriva fissato nella chat privata di ogni suo atleta, con la notifica", async () => {
    const [{ send_announcement: n }] = await rows("coach", "select send_announcement('Sabato la palestra è chiusa.')");
    expect(n).toBe(3);
    for (const who of ["anna", "bruno", "carla"]) {
      const msgs = await rows(who, "select care_link_id, kind, body, pinned_at, announcement_id from messages");
      expect(msgs).toHaveLength(1);
      expect(msgs[0].care_link_id).toBe(L[who]);
      expect(msgs[0].kind).toBe("announcement");
      expect(msgs[0].pinned_at).not.toBeNull();
      const notes = await rows(who, "select title, body from notifications where kind = 'message'");
      expect(notes).toEqual([{ title: "Comunicato di coach", body: "Sabato la palestra è chiusa." }]);
    }
    // Ognuno vede solo la propria chat, non sa chi altro l'ha ricevuto; l'atleta di un altro coach non riceve niente.
    expect(await rows("esterno", "select id from messages")).toHaveLength(0);
    expect(await rows("anna", "select id from announcements")).toHaveLength(0);
    expect(await rows("coach", "select body from announcements")).toEqual([{ body: "Sabato la palestra è chiusa." }]);
    expect(await rows("coach2", "select id from announcements")).toHaveLength(0);
    expect(await rows("master", "select id from announcements")).toHaveLength(1);
  });

  it("il coach può sceglierlo solo per alcuni atleti, e senza fissarlo", async () => {
    const [{ send_announcement: n }] = await rows("coach", `select send_announcement('Solo per voi due', array['${L.anna}', '${L.bruno}']::uuid[], false)`);
    expect(n).toBe(2);
    expect(await rows("carla", "select id from messages where body = 'Solo per voi due'")).toHaveLength(0);
    const [m] = await rows("anna", "select pinned_at from messages where body = 'Solo per voi due'");
    expect(m.pinned_at).toBeNull();
  });

  it("non si manda agli atleti di un altro coach, né da atleta, né vuoto", async () => {
    expect(await fails("coach", `select send_announcement('Ciao', array['${L.esterno}']::uuid[])`)).toBeTruthy();
    expect(await fails("anna", "select send_announcement('Ciao a tutti')")).toBeTruthy();
    expect(await fails("coach", "select send_announcement('   ')")).toBeTruthy();
    expect(await rows("esterno", "select id from messages")).toHaveLength(0);
  });

  it("un atleta non può fingere un comunicato, né il coach legarlo al comunicato di un altro", async () => {
    const [{ id: ann }] = await rows("coach", "select id from announcements limit 1");
    expect(await fails("anna", `insert into messages (care_link_id, sender_id, body, kind) values ('${L.anna}', '${ids.anna}', 'Finto', 'announcement')`)).toBeTruthy();
    expect(await fails("anna", `insert into messages (care_link_id, sender_id, body, kind, announcement_id) values ('${L.anna}', '${ids.anna}', 'Finto', 'announcement', '${ann}')`)).toBeTruthy();
    expect(await fails("coach2", `insert into messages (care_link_id, sender_id, body, kind, announcement_id) values ('${L.esterno}', '${ids.coach2}', 'Finto', 'announcement', '${ann}')`)).toBeTruthy();
    // La normale chat resta com'era.
    await rows("anna", `insert into messages (care_link_id, sender_id, body) values ('${L.anna}', '${ids.anna}', 'Ricevuto!')`);
    expect(await rows("coach", `select body from messages where care_link_id = '${L.anna}' and kind = 'chat'`)).toEqual([{ body: "Ricevuto!" }]);
  });
});

describe("cambi di scheda e alimentazione", () => {
  let program, session;
  it("attivare una scheda lascia il segno «nuova»; cambiare esercizi della scheda attiva uno al giorno", async () => {
    [{ id: program }] = await rows("coach", `insert into programs (athlete_id, professional_id, name) values ('${ids.anna}', '${ids.coach}', 'Upper/Lower') returning id`);
    [{ id: session }] = await rows("coach", `insert into program_sessions (program_id, position, name) values ('${program}', 0, 'Upper') returning id`);
    await rows("coach", `insert into session_exercises (session_id, position, name) values ('${session}', 0, 'Panca piana')`);
    // In bozza non conta niente.
    expect(await rows("coach", `select id from plan_changes where ref_id = '${program}'`)).toHaveLength(0);
    await rows("coach", `select activate_program('${program}')`);
    expect(await rows("coach", `select area, kind, title from plan_changes where ref_id = '${program}'`))
      .toEqual([{ area: "training", kind: "new", title: "Upper/Lower" }]);
    // Il giorno stesso dell'attivazione basta il segno della scheda nuova.
    await rows("coach", `insert into session_exercises (session_id, position, name) values ('${session}', 1, 'Rematore')`);
    expect(await rows("coach", `select kind from plan_changes where ref_id = '${program}'`)).toEqual([{ kind: "new" }]);
    // Il giorno dopo (spostiamo indietro il segno) un esercizio aggiunto conta, una volta sola al giorno.
    await db.exec(`update plan_changes set changed_on = changed_on - 7 where ref_id = '${program}'`);
    await rows("coach", `update session_exercises set sets = 5, load = '80' where session_id = '${session}' and position = 0`);
    expect(await rows("coach", `select kind from plan_changes where ref_id = '${program}' and kind = 'exercises'`)).toHaveLength(0);
    await rows("coach", `update session_exercises set name = 'Panca inclinata' where session_id = '${session}' and position = 0`);
    await rows("coach", `insert into session_exercises (session_id, position, name) values ('${session}', 2, 'Curl')`);
    expect(await rows("coach", `select kind from plan_changes where ref_id = '${program}' and kind = 'exercises'`)).toHaveLength(1);
  });

  it("una dieta attivata lascia il segno dal giorno in cui vale", async () => {
    const content = JSON.stringify({ schema: 1, dayTypes: [] });
    const [{ id: plan }] = await rows("nutri", `insert into nutrition_plans (athlete_id, created_by, version, content, valid_from, title)
      values ($1, $2, 1, $3, '2026-12-01', 'Dieta inverno') returning id`, [ids.anna, ids.nutri, content]);
    await rows("nutri", `select activate_nutrition_plan('${plan}')`);
    expect(await rows("nutri", `select area, title, changed_on::text as d from plan_changes where ref_id = '${plan}'`))
      .toEqual([{ area: "nutrition", title: "Dieta inverno v1", d: "2026-12-01" }]);
  });

  it("ognuno vede solo ciò che gli spetta, e nessuno lo scrive a mano", async () => {
    expect((await rows("anna", "select area from plan_changes order by area")).map(r => r.area)).toEqual(["nutrition", "training", "training"]);
    // Il nutrizionista non segue l'allenamento di Anna: vede solo la dieta.
    expect((await rows("nutri", "select area from plan_changes")).map(r => r.area)).toEqual(["nutrition"]);
    expect(await rows("coach2", "select id from plan_changes")).toHaveLength(0);
    expect(await rows("bruno", "select id from plan_changes")).toHaveLength(0);
    expect(await rows("master", "select id from plan_changes")).toHaveLength(3);
    expect(await fails("coach", `insert into plan_changes (athlete_id, area, kind, ref_id, changed_on) values ('${ids.anna}', 'training', 'new', gen_random_uuid(), current_date)`)).toBeTruthy();
    expect(await fails("anna", "delete from plan_changes")).toBeTruthy();
    expect(await rows("anna", "select id from plan_changes")).toHaveLength(3);
  });
});

describe("gruppi di atleti", () => {
  let group;
  it("il coach crea un gruppo con i suoi atleti e manda il comunicato solo a quel gruppo", async () => {
    [{ id: group }] = await rows("coach", `insert into athlete_groups (professional_id, name) values ('${ids.coach}', 'Gara di marzo') returning id`);
    await rows("coach", `insert into athlete_group_members (group_id, care_link_id) values ('${group}', '${L.anna}'), ('${group}', '${L.carla}')`);
    const links = (await rows("coach", `select care_link_id from athlete_group_members where group_id = '${group}'`)).map(r => r.care_link_id);
    const [{ send_announcement: n }] = await rows("coach", "select send_announcement('Peak week da lunedì', $1::uuid[])", [links]);
    expect(n).toBe(2);
    expect(await rows("bruno", "select id from messages where body = 'Peak week da lunedì'")).toHaveLength(0);
  });

  it("non ci mette atleti di altri, e nessun altro vede i suoi gruppi", async () => {
    expect(await fails("coach", `insert into athlete_group_members (group_id, care_link_id) values ('${group}', '${L.esterno}')`)).toBeTruthy();
    expect(await fails("coach", `insert into athlete_group_members (group_id, care_link_id) values ('${group}', '${L.annaNutri}')`)).toBeTruthy();
    expect(await fails("coach2", `insert into athlete_group_members (group_id, care_link_id) values ('${group}', '${L.esterno}')`)).toBeTruthy();
    expect(await rows("coach2", "select id from athlete_groups")).toHaveLength(0);
    expect(await rows("anna", "select id from athlete_groups")).toHaveLength(0);
    expect(await rows("anna", "select group_id from athlete_group_members")).toHaveLength(0);
    expect(await fails("coach", `insert into athlete_groups (professional_id, name) values ('${ids.coach2}', 'Intruso')`)).toBeTruthy();
    expect(await rows("master", "select name from athlete_groups")).toEqual([{ name: "Gara di marzo" }]);
  });
});

describe("nota del coach sul cambio", () => {
  it("il coach scrive la nota sull'ultimo cambio della scheda, l'atleta la legge e la segna come letta", async () => {
    const [{ id: program }] = await rows("coach", "select id from programs where name = 'Upper/Lower'");
    const [{ note_plan_change: change }] = await rows("coach", "select note_plan_change($1, $2)", [program, "Ho tolto la panca piana: spalla."]);
    expect(change).toBeTruthy();
    const [c] = await rows("anna", "select kind, note, note_seen_at from plan_changes where id = $1", [change]);
    expect(c).toMatchObject({ kind: "exercises", note: "Ho tolto la panca piana: spalla.", note_seen_at: null });
    // Bruno non può segnarla, Anna sì.
    await rows("bruno", "select seen_plan_change($1)", [change]);
    expect((await rows("anna", "select note_seen_at from plan_changes where id = $1", [change]))[0].note_seen_at).toBeNull();
    await rows("anna", "select seen_plan_change($1)", [change]);
    expect((await rows("anna", "select note_seen_at from plan_changes where id = $1", [change]))[0].note_seen_at).not.toBeNull();
    // Cambiare la nota la rimette da leggere.
    await rows("coach", "select note_plan_change($1, $2)", [program, "Ho tolto la panca piana per la spalla, riprova tra 3 settimane."]);
    expect((await rows("anna", "select note_seen_at from plan_changes where id = $1", [change]))[0].note_seen_at).toBeNull();
  });

  it("un altro coach, il nutrizionista sulla scheda e l'atleta non possono scriverla", async () => {
    const [{ id: program }] = await rows("coach", "select id from programs where name = 'Upper/Lower'");
    expect(await fails("coach2", "select note_plan_change($1, 'x')", [program])).toBeTruthy();
    expect(await fails("nutri", "select note_plan_change($1, 'x')", [program])).toBeTruthy();
    expect(await fails("anna", "select note_plan_change($1, 'x')", [program])).toBeTruthy();
    expect(await fails("anna", "update plan_changes set note = 'mia'")).toBeTruthy();
  });
});

describe("note private datate", () => {
  it("il coach scrive note datate sui suoi atleti; l'atleta, gli altri coach e il nutrizionista non le vedono", async () => {
    await rows("coach", `insert into coach_note_entries (athlete_id, professional_id, noted_on, body) values ('${ids.anna}', '${ids.coach}', '2026-12-01', 'Prima visita: obiettivo gara')`);
    await rows("coach", `insert into coach_note_entries (athlete_id, professional_id, body) values ('${ids.anna}', '${ids.coach}', 'Spalla dolorante')`);
    expect(await rows("coach", "select body from coach_note_entries order by noted_on desc")).toHaveLength(2);
    expect(await rows("anna", "select id from coach_note_entries")).toHaveLength(0);
    expect(await rows("nutri", "select id from coach_note_entries")).toHaveLength(0);
    expect(await rows("coach2", "select id from coach_note_entries")).toHaveLength(0);
    expect(await rows("master", "select id from coach_note_entries")).toHaveLength(2);
    expect(await fails("coach", `insert into coach_note_entries (athlete_id, professional_id, body) values ('${ids.esterno}', '${ids.coach}', 'Non mio')`)).toBeTruthy();
    expect(await fails("coach2", `insert into coach_note_entries (athlete_id, professional_id, body) values ('${ids.anna}', '${ids.coach}', 'Finto')`)).toBeTruthy();
  });
});

describe("novità dal coach", () => {
  it("il cambio di esercizi ricorda cosa entra e cosa esce; tolto e rimesso si annulla", async () => {
    const [{ id: program }] = await rows("coach", "select id from programs where name = 'Upper/Lower'");
    const [c] = await rows("anna", `select added, removed from plan_changes where ref_id = '${program}' and kind = 'exercises'`);
    expect(c.added.sort()).toEqual(["Curl", "Panca inclinata"]);
    expect(c.removed).toEqual(["Panca piana"]);
    // L'editor che risalva la seduta (toglie e rimette lo stesso esercizio) non lascia tracce.
    await rows("coach", `delete from session_exercises where name = 'Curl'`);
    await rows("coach", `insert into session_exercises (session_id, position, name) select session_id, 2, 'Curl' from session_exercises where name = 'Rematore'`);
    const [d] = await rows("anna", `select added, removed from plan_changes where ref_id = '${program}' and kind = 'exercises'`);
    expect(d.added.sort()).toEqual(["Curl", "Panca inclinata"]);
    expect(d.removed).toEqual(["Panca piana"]);
  });

  it("solo l'atleta segna le sue novità come viste, e con loro la nota", async () => {
    const news = await rows("anna", "select id from plan_changes where athlete_seen_at is null");
    expect(news.length).toBeGreaterThan(0);
    const list = `{${news.map(n => n.id).join(",")}}`;
    await rows("bruno", "select seen_plan_changes($1)", [list]);
    await rows("coach", "select seen_plan_changes($1)", [list]);
    expect(await rows("anna", "select id from plan_changes where athlete_seen_at is null")).toHaveLength(news.length);
    await rows("anna", "select seen_plan_changes($1)", [list]);
    expect(await rows("anna", "select id from plan_changes where athlete_seen_at is null")).toHaveLength(0);
    expect(await rows("anna", "select id from plan_changes where note <> '' and note_seen_at is null")).toHaveLength(0);
    expect(await fails("anna", "update plan_changes set athlete_seen_at = null")).toBeTruthy();
  });
});

describe("check-in rivisti dal coach", () => {
  it("il coach segna come rivisto un check-in confermato del suo atleta; gli altri no", async () => {
    const [{ id: done }] = await db.query(`insert into weekly_checkins (athlete_id, week_end, status, confirmed_at) values ('${ids.anna}', '2026-12-06', 'confirmed', now()) returning id`).then(r => r.rows);
    const [{ id: draft }] = await db.query(`insert into weekly_checkins (athlete_id, week_end) values ('${ids.anna}', '2026-12-13') returning id`).then(r => r.rows);
    await rows("coach", `insert into checkin_reviews (weekly_checkin_id, professional_id) values ('${done}', '${ids.coach}')`);
    expect(await fails("coach", `insert into checkin_reviews (weekly_checkin_id, professional_id) values ('${draft}', '${ids.coach}')`)).toBeTruthy();
    expect(await fails("coach2", `insert into checkin_reviews (weekly_checkin_id, professional_id) values ('${done}', '${ids.coach2}')`)).toBeTruthy();
    expect(await fails("anna", `insert into checkin_reviews (weekly_checkin_id, professional_id) values ('${done}', '${ids.anna}')`)).toBeTruthy();
    expect(await fails("coach2", `insert into checkin_reviews (weekly_checkin_id, professional_id) values ('${done}', '${ids.coach}')`)).toBeTruthy();
    expect(await rows("anna", "select * from checkin_reviews")).toHaveLength(0);
    expect(await rows("coach2", "select * from checkin_reviews")).toHaveLength(0);
    expect(await rows("master", "select * from checkin_reviews")).toHaveLength(1);
    // Il coach può togliere il segno (rivedere di nuovo).
    await rows("coach", `delete from checkin_reviews where weekly_checkin_id = '${done}'`);
    expect(await rows("coach", "select * from checkin_reviews")).toHaveLength(0);
  });
});

describe("ultima visita del coach", () => {
  it("il coach la scrive solo per i suoi atleti; l'atleta e gli altri non la vedono", async () => {
    await rows("coach", `insert into coach_visits (professional_id, athlete_id) values ('${ids.coach}', '${ids.anna}')`);
    await rows("coach", `update coach_visits set visited_at = now() where athlete_id = '${ids.anna}'`);
    expect(await rows("coach", "select athlete_id from coach_visits")).toHaveLength(1);
    expect(await fails("coach", `insert into coach_visits (professional_id, athlete_id) values ('${ids.coach}', '${ids.esterno}')`)).toBeTruthy();
    expect(await fails("coach2", `insert into coach_visits (professional_id, athlete_id) values ('${ids.coach}', '${ids.esterno}')`)).toBeTruthy();
    expect(await rows("anna", "select * from coach_visits")).toHaveLength(0);
    expect(await rows("coach2", "select * from coach_visits")).toHaveLength(0);
    expect(await rows("master", "select * from coach_visits")).toHaveLength(1);
  });
});
