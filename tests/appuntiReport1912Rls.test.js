// Appunti del coach sul report settimanale e commenti del report mandati in chat (Nave 19/12).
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

let W = {};
beforeAll(async () => {
  W.anna = (await db.query(`insert into weekly_checkins (athlete_id, week_end) values ('${ids.anna}', '2026-12-13') returning id`)).rows[0].id;
  W.esterno = (await db.query(`insert into weekly_checkins (athlete_id, week_end) values ('${ids.esterno}', '2026-12-13') returning id`)).rows[0].id;
});

describe("appunti del coach sul report", () => {
  it("il coach scrive un appunto per settimana e per voce; li vede solo lui", async () => {
    await rows("coach", `insert into coach_report_notes (athlete_id, week_end, field_key, body) values ('${ids.anna}', '2026-12-13', '', 'Settimana di viaggio'), ('${ids.anna}', '2026-12-13', 'weight', 'Ritenzione dopo la cena fuori')`);
    expect(await rows("coach", "select field_key, body from coach_report_notes order by field_key")).toEqual([
      { field_key: "", body: "Settimana di viaggio" }, { field_key: "weight", body: "Ritenzione dopo la cena fuori" }]);
    expect(await rows("anna", "select * from coach_report_notes")).toHaveLength(0);
    expect(await rows("coach2", "select * from coach_report_notes")).toHaveLength(0);
    expect(await rows("nutri", "select * from coach_report_notes")).toHaveLength(0);
    expect(await rows("master", "select * from coach_report_notes")).toHaveLength(2);
  });
  it("non si scrivono appunti su atleti non seguiti o senza check-in, né a nome di altri", async () => {
    expect(await fails("coach", `insert into coach_report_notes (athlete_id, week_end, body) values ('${ids.esterno}', '2026-12-13', 'x')`)).toBeTruthy();
    expect(await fails("nutri", `insert into coach_report_notes (athlete_id, week_end, body) values ('${ids.anna}', '2026-12-13', 'x')`)).toBeTruthy();
    expect(await fails("coach", `insert into coach_report_notes (coach_id, athlete_id, week_end, body) values ('${ids.coach2}', '${ids.anna}', '2026-12-13', 'x')`)).toBeTruthy();
    expect(await fails("anna", `insert into coach_report_notes (athlete_id, week_end, body) values ('${ids.anna}', '2026-12-13', 'x')`)).toBeTruthy();
  });
  it("il coach aggiorna e cancella i propri appunti", async () => {
    await rows("coach", `update coach_report_notes set body = 'Aggiornato' where field_key = 'weight'`);
    await rows("coach", `delete from coach_report_notes where field_key = ''`);
    expect(await rows("coach", "select body from coach_report_notes")).toEqual([{ body: "Aggiornato" }]);
  });
});

describe("commento del report in chat", () => {
  it("il coach manda in chat il suo commento: il messaggio porta il collegamento al filo", async () => {
    const [{ id: c }] = await rows("coach", `insert into checkin_comments (weekly_checkin_id, author_id, field_key, body) values ('${W.anna}', '${ids.coach}', 'weight', 'Peso su di 0,5: parliamone') returning id`);
    await rows("coach", `insert into messages (care_link_id, sender_id, body, checkin_comment_id) values ('${L.anna}', '${ids.coach}', 'Peso su di 0,5: parliamone', '${c}')`);
    const msgs = await rows("anna", "select checkin_comment_id from messages where checkin_comment_id is not null");
    expect(msgs).toEqual([{ checkin_comment_id: c }]);
    W.comment = c;
  });
  it("non si collega un commento di un altro report, di un altro autore o in un'altra chat", async () => {
    const [{ id: other }] = await rows("coach2", `insert into checkin_comments (weekly_checkin_id, author_id, body) values ('${W.esterno}', '${ids.coach2}', 'Ciao') returning id`);
    expect(await fails("coach", `insert into messages (care_link_id, sender_id, body, checkin_comment_id) values ('${L.anna}', '${ids.coach}', 'x', '${other}')`)).toBeTruthy();
    expect(await fails("coach", `insert into messages (care_link_id, sender_id, body, checkin_comment_id) values ('${L.bruno}', '${ids.coach}', 'x', '${W.comment}')`)).toBeTruthy();
    expect(await fails("anna", `insert into messages (care_link_id, sender_id, body, checkin_comment_id) values ('${L.anna}', '${ids.anna}', 'x', '${W.comment}')`)).toBeTruthy();
  });
});

// Nave 20/12: il post si scrive su qualsiasi casella, anche se l'atleta non ha ancora iniziato il resoconto.
describe("post del report senza resoconto dell'atleta", () => {
  it("il coach pubblica un post su una settimana non iniziata e lo manda in chat; l'atleta lo legge", async () => {
    const [{ id: c, weekly_checkin_id: w }] = await rows("coach", `insert into checkin_comments (athlete_id, week_end, author_id, field_key, body) values ('${ids.bruno}', '2026-12-20', '${ids.coach}', 'sleep_quality', 'Sonno in calo: come va la sera?') returning id, weekly_checkin_id`);
    expect(w).toBeNull();
    await rows("coach", `insert into messages (care_link_id, sender_id, body, checkin_comment_id) values ('${L.bruno}', '${ids.coach}', 'Sonno in calo', '${c}')`);
    expect(await rows("bruno", "select body from checkin_comments")).toEqual([{ body: "Sonno in calo: come va la sera?" }]);
    expect(await rows("anna", "select * from checkin_comments where athlete_id = $1", [ids.bruno])).toHaveLength(0);
    W.bruno = c;
  });
  it("l'atleta risponde nel filo e la risposta eredita atleta, settimana e voce", async () => {
    const [r] = await rows("bruno", `insert into checkin_comments (author_id, kind, reply_to, body, athlete_id, week_end) values ('${ids.bruno}', 'answer', '${W.bruno}', 'Vado a letto tardi', '${ids.anna}', '2020-01-01') returning athlete_id, week_end, field_key`);
    expect(r).toEqual({ athlete_id: ids.bruno, week_end: expect.anything(), field_key: "sleep_quality" });
    expect(await rows("bruno", "select count(*)::int n from checkin_comments where week_end = '2026-12-20'")).toEqual([{ n: 2 }]);
  });
  it("quando l'atleta inizia il resoconto, i post gli si agganciano", async () => {
    const [{ id }] = await rows("bruno", `insert into weekly_checkins (athlete_id, week_end) values ('${ids.bruno}', '2026-12-20') returning id`);
    expect(await rows("bruno", "select distinct weekly_checkin_id from checkin_comments where athlete_id = $1", [ids.bruno])).toEqual([{ weekly_checkin_id: id }]);
  });
  it("niente post su atleti non seguiti, a nome di altri o dall'atleta stesso", async () => {
    expect(await fails("coach", `insert into checkin_comments (athlete_id, week_end, author_id, body) values ('${ids.esterno}', '2026-12-20', '${ids.coach}', 'x')`)).toBeTruthy();
    expect(await fails("nutri", `insert into checkin_comments (athlete_id, week_end, author_id, body) values ('${ids.anna}', '2026-12-20', '${ids.nutri}', 'x')`)).toBeTruthy();
    expect(await fails("coach", `insert into checkin_comments (athlete_id, week_end, author_id, body) values ('${ids.bruno}', '2026-12-20', '${ids.coach2}', 'x')`)).toBeTruthy();
    expect(await fails("bruno", `insert into checkin_comments (athlete_id, week_end, author_id, body) values ('${ids.bruno}', '2026-12-20', '${ids.bruno}', 'x')`)).toBeTruthy();
    // Un altro coach non può rispondere a un filo non suo per entrare nella settimana di un altro atleta.
    expect(await fails("coach2", `insert into checkin_comments (author_id, reply_to, body) values ('${ids.coach2}', '${W.bruno}', 'x')`)).toBeTruthy();
  });
  it("l'atleta riceve la notifica con il link alla settimana", async () => {
    const n = await db.query(`select link from notifications where recipient_id = $1 and kind = 'checkin_comment'`, [ids.bruno]);
    expect(n.rows.map(r => r.link)).toContain("/settimanale?settimana=2026-12-20");
  });
});
