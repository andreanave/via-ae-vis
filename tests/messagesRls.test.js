// Fase 6: chat e notifiche.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  nutri: "00000000-0000-0000-0000-00000000000e",
  other: "00000000-0000-0000-0000-00000000000f",
  master: "00000000-0000-0000-0000-0000000000ff",
};
const email = key => `${key}@test.local`;
let db, coachLink, nutriLink;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${email(key)}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email(key), JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.nutri}', '${ids.other}');
    update profiles set is_master = true where id = '${ids.master}';`);
  [{ id: coachLink }] = (await db.query(`insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['training','checkin']) returning id`)).rows;
  [{ id: nutriLink }] = (await db.query(`insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.nutri}', array['nutrition']) returning id`)).rows;
});

describe("chat", () => {
  it("atleta e coach si scrivono; il messaggio genera una notifica per chi lo riceve", async () => {
    await rows("athlete", `insert into messages (care_link_id, sender_id, body) values ('${coachLink}', '${ids.athlete}', 'Ciao coach')`);
    await rows("coach", `insert into messages (care_link_id, sender_id, body) values ('${coachLink}', '${ids.coach}', 'Ciao!')`);
    expect(await rows("athlete", `select body from messages where care_link_id = '${coachLink}' order by created_at`)).toHaveLength(2);
    const [n] = await rows("coach", "select title, link from notifications");
    expect(n.title).toBe("athlete");
    expect(n.link).toMatch(new RegExp(`^/messaggi/${coachLink}\\?m=`));
  });

  it("il nutrizionista e un estraneo non leggono la chat con il coach, il master sì", async () => {
    expect(await rows("nutri", `select id from messages where care_link_id = '${coachLink}'`)).toHaveLength(0);
    expect(await rows("other", "select id from messages")).toHaveLength(0);
    expect(await rows("master", "select id from messages")).toHaveLength(2);
  });

  it("nessuno scrive a nome di un altro o in una chat non sua", async () => {
    await expect(rows("other", `insert into messages (care_link_id, sender_id, body) values ('${coachLink}', '${ids.other}', 'x')`)).rejects.toThrow();
    await expect(rows("coach", `insert into messages (care_link_id, sender_id, body) values ('${coachLink}', '${ids.athlete}', 'x')`)).rejects.toThrow();
    await expect(rows("master", `insert into messages (care_link_id, sender_id, body) values ('${coachLink}', '${ids.master}', 'x')`)).rejects.toThrow();
  });

  it("solo il destinatario segna come letto e non può cambiare il testo", async () => {
    await rows("athlete", `update messages set read_at = now() where sender_id = '${ids.coach}'`);
    await rows("athlete", `update messages set read_at = now() where sender_id = '${ids.athlete}'`);
    const r = await rows("coach", "select sender_id, read_at from messages order by created_at");
    expect(r[0].read_at).toBeNull();
    expect(r[1].read_at).not.toBeNull();
    await expect(rows("athlete", `update messages set body = 'x'`)).rejects.toThrow();
  });

  it("messaggi ripetuti non accumulano notifiche non lette", async () => {
    await rows("athlete", `insert into messages (care_link_id, sender_id, body) values ('${coachLink}', '${ids.athlete}', 'Secondo')`);
    const n = await rows("coach", "select body from notifications where read_at is null");
    expect(n).toEqual([{ body: "Secondo" }]);
  });
});

describe("notifiche", () => {
  it("il check-in settimanale confermato avvisa solo i professionisti con il check-in", async () => {
    await rows("athlete", `insert into weekly_checkins (athlete_id, week_end, status) values ('${ids.athlete}', '2026-11-29', 'confirmed')`);
    expect(await rows("coach", "select id from notifications where kind = 'weekly_confirmed'")).toHaveLength(1);
    expect(await rows("nutri", "select id from notifications")).toHaveLength(0);
  });

  it("la domanda del coach sul check-in arriva all'atleta", async () => {
    const [w] = await rows("athlete", "select id from weekly_checkins");
    await rows("coach", `insert into checkin_comments (weekly_checkin_id, author_id, kind, body) values ('${w.id}', '${ids.coach}', 'question', 'Come hai dormito?')`);
    expect((await rows("athlete", "select title from notifications where kind = 'checkin_comment'"))[0].title).toMatch(/domanda/);
  });

  it("l'attivazione di una scheda avvisa l'atleta", async () => {
    const [p] = await rows("coach", `insert into programs (athlete_id, professional_id, name) values ('${ids.athlete}', '${ids.coach}', 'Blocco 1') returning id`);
    await rows("coach", "select activate_program($1)", [p.id]);
    expect(await rows("athlete", "select body from notifications where kind = 'program_active'")).toEqual([{ body: "Blocco 1" }]);
  });

  it("le notifiche non si creano dal browser e restano private", async () => {
    await expect(rows("athlete", `insert into notifications (recipient_id, kind, title) values ('${ids.coach}', 'message', 'finta')`)).rejects.toThrow();
    await expect(rows("athlete", `select notify('${ids.coach}', 'message', 'x', 'y', '/')`)).rejects.toThrow();
    expect(await rows("other", "select id from notifications")).toHaveLength(0);
  });
});

describe("messaggi programmati e fissati", () => {
  const future = "now() + interval '2 days'";
  it("un messaggio programmato lo vede solo chi l'ha scritto, e la notifica resta nascosta", async () => {
    await rows("coach", `insert into messages (care_link_id, sender_id, body, created_at) values ('${coachLink}', '${ids.coach}', 'Domani pesata a digiuno', ${future})`);
    expect(await rows("coach", "select body from messages where body like 'Domani%'")).toHaveLength(1);
    expect(await rows("athlete", "select body from messages where body like 'Domani%'")).toHaveLength(0);
    expect(await rows("athlete", "select body from notifications where body like 'Domani%'")).toHaveLength(0);
    // Il messaggio programmato non toglie la notifica di un messaggio già arrivato.
    expect(await rows("athlete", "select id from notifications where kind = 'message'")).toHaveLength(1);
    // All'ora stabilita compare (qui si sposta indietro l'ora del messaggio e della notifica).
    await db.exec("update messages set created_at = now() - interval '1 minute' where body like 'Domani%'; update notifications set created_at = now() - interval '1 minute' where body like 'Domani%';");
    expect(await rows("athlete", "select body from messages where body like 'Domani%'")).toHaveLength(1);
    expect(await rows("athlete", "select body from notifications where body like 'Domani%'")).toHaveLength(1);
  });

  it("non si retrodata un messaggio e non si programma oltre 60 giorni", async () => {
    await rows("athlete", `insert into messages (care_link_id, sender_id, body, created_at) values ('${coachLink}', '${ids.athlete}', 'Retrodatato', '2020-01-01')`);
    const [m] = await rows("athlete", "select created_at from messages where body = 'Retrodatato'");
    expect(new Date(m.created_at).getFullYear()).toBeGreaterThan(2025);
    await expect(rows("athlete", `insert into messages (care_link_id, sender_id, body, created_at) values ('${coachLink}', '${ids.athlete}', 'Lontano', now() + interval '90 days')`)).rejects.toThrow();
  });

  it("chi l'ha scritto annulla un programmato (con la sua notifica), non un messaggio già partito", async () => {
    await rows("coach", `insert into messages (care_link_id, sender_id, body, created_at) values ('${coachLink}', '${ids.coach}', 'Da annullare', ${future})`);
    await rows("athlete", "delete from messages where body = 'Da annullare'");
    expect(await rows("coach", "select id from messages where body = 'Da annullare'")).toHaveLength(1);
    await rows("coach", "delete from messages where body = 'Da annullare'");
    expect(await rows("coach", "select id from messages where body = 'Da annullare'")).toHaveLength(0);
    expect((await db.query("select id from notifications where body = 'Da annullare'")).rows).toHaveLength(0);
    await rows("coach", "delete from messages where body = 'Ciao!'");
    expect(await rows("coach", "select id from messages where body = 'Ciao!'")).toHaveLength(1);
  });

  it("le due parti fissano un messaggio; estranei, master e programmati no", async () => {
    const [m] = await rows("athlete", "select id from messages where body = 'Ciao coach'");
    await rows("coach", "select pin_message($1, true)", [m.id]);
    const [pinned] = await rows("athlete", "select pinned_at, pinned_by from messages where id = $1", [m.id]);
    expect(pinned.pinned_at).not.toBeNull();
    expect(pinned.pinned_by).toBe(ids.coach);
    await expect(rows("other", "select pin_message($1, false)", [m.id])).rejects.toThrow();
    await expect(rows("master", "select pin_message($1, false)", [m.id])).rejects.toThrow();
    await rows("athlete", "select pin_message($1, false)", [m.id]);
    expect((await rows("coach", "select pinned_at from messages where id = $1", [m.id]))[0].pinned_at).toBeNull();
    await expect(rows("athlete", "update messages set pinned_at = now() where id = $1", [m.id])).rejects.toThrow();
    await rows("coach", `insert into messages (care_link_id, sender_id, body, created_at) values ('${coachLink}', '${ids.coach}', 'Futuro', ${future})`);
    const [f] = await rows("coach", "select id from messages where body = 'Futuro'");
    await expect(rows("coach", "select pin_message($1, true)", [f.id])).rejects.toThrow();
  });
});

describe("risposte citate e post (4/12)", () => {
  it("una risposta cita un messaggio della stessa conversazione, non di un'altra", async () => {
    const [m] = await rows("athlete", `insert into messages (care_link_id, sender_id, body) values ('${coachLink}', '${ids.athlete}', 'Domanda sulla panca') returning id`);
    const [r] = await rows("coach", `insert into messages (care_link_id, sender_id, body, reply_to) values ('${coachLink}', '${ids.coach}', 'Risposta', '${m.id}') returning reply_to`);
    expect(r.reply_to).toBe(m.id);
    await expect(rows("athlete", `insert into messages (care_link_id, sender_id, body, reply_to) values ('${nutriLink}', '${ids.athlete}', 'x', '${m.id}')`)).rejects.toThrow(/same conversation/);
  });

  it("un post con contesto avvisa con il link diretto al messaggio", async () => {
    const [p] = await rows("athlete", `insert into messages (care_link_id, sender_id, body, kind, context) values ('${coachLink}', '${ids.athlete}', 'Com''è la tecnica?', 'post', '{"type":"exercise","exercise":"Panca piana","sets":"80×8"}') returning id`);
    const n = await rows("coach", "select title, link from notifications where kind = 'message' and read_at is null");
    expect(n).toEqual([{ title: "athlete · nuovo post", link: `/messaggi/${coachLink}?m=${p.id}` }]);
    await expect(rows("athlete", `insert into messages (care_link_id, sender_id, body, kind, reply_to) values ('${coachLink}', '${ids.athlete}', 'x', 'post', '${p.id}')`)).rejects.toThrow();
  });
});
