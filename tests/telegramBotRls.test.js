// Bot Telegram, secondo giro: video riconosciuti nel gruppo, avvisi del gruppo, impostazioni del coach, riepiloghi.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const id = n => `00000000-0000-0000-0000-0000000000${n}`;
const ids = { athlete: id("0a"), coach: id("0c"), other: id("0f"), stranger: id("0b") };
const CHAT = -1001234567890;
const EX = { panca: "aaaaaaaa-0000-0000-0000-000000000001", squat: "bbbbbbbb-0000-0000-0000-000000000002", curl: "cccccccc-0000-0000-0000-000000000003" };
const W = id("77");
let db, link;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const fails = async (key, sql) => { await expect(rows(key, sql)).rejects.toThrow(); };
const service = async (sql, params) => {
  await db.exec("set role service_role; select set_config('request.jwt.claim.sub', '', false);");
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const one = async (sql, params) => Object.values((await service(sql, params))[0])[0];
const post = async tg => (await db.query("select id, body, kind, context, source, sender_id from messages where telegram_msg = $1", [tg])).rows[0];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, uid] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [uid, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.other}');
    insert into studios (id, name, brand_name, created_by) values ('${id("55")}', 'S', 'Studio Prova', '${ids.coach}');
    insert into studio_members (studio_id, profile_id, role) values ('${id("55")}', '${ids.coach}', 'owner');`);
  [{ id: link }] = (await db.query(`insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', '{training,checkin}') returning id`)).rows;
  for (const [key, chat] of [["coach", 111], ["athlete", 333], ["other", 222]]) {
    const [{ telegram_pair_code: code }] = await rows(key, "select telegram_pair_code()");
    await service(`select telegram_link('${code}', ${chat}, '${key}')`);
  }
  await db.exec(`insert into programs (id, athlete_id, professional_id, status) values ('${id("61")}', '${ids.athlete}', '${ids.coach}', 'active');
    insert into program_sessions (id, program_id, position, name) values ('${id("62")}', '${id("61")}', 1, 'Upper 1');
    insert into session_exercises (id, session_id, position, name, film) values
      ('${EX.panca}', '${id("62")}', 1, 'Panca piana', 'ultima serie'), ('${EX.squat}', '${id("62")}', 2, 'Squat', 'di lato'), ('${EX.curl}', '${id("62")}', 3, 'Curl', '');
    insert into workout_logs (id, athlete_id, program_id, session_id, session_name, performed_on, status, started_at, finished_at)
      values ('${W}', '${ids.athlete}', '${id("61")}', '${id("62")}', 'Upper 1', (now() at time zone 'Europe/Rome')::date, 'done', now() - interval '2 hours', now() - interval '30 minutes');
    insert into set_logs (id, workout_id, session_exercise_id, set_index, load, reps, done_at, kind) values
      (gen_random_uuid(), '${W}', '${EX.panca}', 0, 40, 8, now(), 'warmup'), (gen_random_uuid(), '${W}', '${EX.panca}', 1, 82.50, 8, now(), 'work'),
      (gen_random_uuid(), '${W}', '${EX.panca}', 2, 80, 7, now(), 'work');
    update notifications set pushed_at = now(), group_at = now();`);
});

describe("collegamento del gruppo", () => {
  it("prima della conferma e del consenso il bot non segnala video e dice perché", async () => {
    const [{ telegram_group_code: code }] = await rows("coach", `select telegram_group_code('${link}')`);
    expect(await one(`select telegram_group_link('${code}', ${CHAT}, 'Gruppo', 111)`)).toBe("ok");
    expect(await one(`select telegram_group_entry(${CHAT}, 5)`)).toEqual({ studio: "Studio Prova", welcome: "" });
    expect(await one(`select telegram_video_options(${CHAT}, 333)`)).toEqual({ state: "gruppo" });
    expect(await service("select * from telegram_group_waiting()")).toHaveLength(0);
    await rows("coach", `select telegram_group_confirm('${link}')`);
    expect(await one(`select telegram_video_options(${CHAT}, 333)`)).toEqual({ state: "consenso" });
    expect(await one(`select telegram_video_save(${CHAT}, 333, 9, '')`)).toBeNull();
    expect(await one(`select telegram_video_options(${CHAT}, 999)`)).toEqual({ state: "sconosciuto" });
    await rows("athlete", `select telegram_group_mirror('${link}', true)`);
  });
  it("la conferma scrive il link del gruppo per i video, senza toccare uno già messo dal coach", async () => {
    expect((await rows("athlete", "select telegram_url u from care_links"))[0].u).toBe("https://t.me/c/1234567890/5");
    await db.exec(`update care_links set telegram_url = 'https://t.me/mio' where id = '${link}'`);
    await rows("coach", `select telegram_group_confirm('${link}')`);
    expect((await rows("athlete", "select telegram_url u from care_links"))[0].u).toBe("https://t.me/mio");
  });
});

describe("video dell'atleta nel gruppo", () => {
  it("prima quelli chiesti dal coach, poi gli altri della seduta", async () => {
    const o = await one(`select telegram_video_options(${CHAT}, 333)`);
    expect(o.list.map(x => [x.name, x.pending])).toEqual([["Panca piana", true], ["Squat", true], ["Curl", false]]);
    expect(await one(`select telegram_video_options(${CHAT}, 111)`)).toEqual({ state: "coach" });
    expect(await one(`select telegram_video_options(${CHAT}, 222)`)).toEqual({ state: "sconosciuto" });
  });
  it("diventa un post per il coach con esercizio, serie e link; ripetuto resta uno; niente push doppia", async () => {
    const mid = await one(`select telegram_video_save(${CHAT}, 333, 40, '', '${EX.panca}', '${W}')`);
    expect(await one(`select telegram_video_save(${CHAT}, 333, 40, '', '${EX.panca}', '${W}')`)).toBe(mid);
    const p = await post(40);
    expect(p).toMatchObject({ body: "Ho mandato su Telegram il video di Panca piana.", kind: "post", source: "telegram", sender_id: ids.athlete });
    expect(p.context).toMatchObject({ type: "video", exercise: "Panca piana", session: "Upper 1", sets: "82,5×8 · 80×7", telegram: "https://t.me/c/1234567890/40" });
    expect((await rows("coach", "select title, pushed_at is not null p from notifications where kind = 'message'"))).toEqual([{ title: "athlete · nuovo video", p: true }]);
    expect((await one(`select telegram_group_videos(${CHAT}, 333)`)).list.map(x => x.name)).toEqual(["Squat"]);
  });
  it("il coach risponde al video nel gruppo: la risposta va sotto quel post; un suo video lascia il link", async () => {
    const mid = (await post(40)).id;
    await service(`select telegram_group_message(${CHAT}, 111, 'Scendi più piano', 41, 40)`);
    await service(`select telegram_coach_video(${CHAT}, 111, 42, '', 40)`);
    const r = (await db.query("select body, context, sender_id from messages where reply_to = $1 order by telegram_msg", [mid])).rows;
    expect(r.map(x => [x.body, x.sender_id])).toEqual([["Scendi più piano", ids.coach], ["Ho mandato un video su Telegram.", ids.coach]]);
    expect(r[1].context).toEqual({ type: "telegram_video", telegram: "https://t.me/c/1234567890/42" });
  });
  it("senza esercizio arriva lo stesso, poi l'atleta lo sceglie; solo nel suo gruppo", async () => {
    const mid = await one(`select telegram_video_save(${CHAT}, 333, 50, '')`);
    expect((await post(50)).context.exercise).toBe("");
    expect(await one(`select telegram_video_set('${mid}', ${CHAT}, 222, 'bbbbbbbb')`)).toBeNull();
    expect(await one(`select telegram_video_set('${mid}', -999, 333, 'bbbbbbbb')`)).toBeNull();
    expect(await one(`select telegram_video_set('${mid}', ${CHAT}, 333, 'dddddddd')`)).toBeNull();
    expect(await one(`select telegram_video_set('${mid}', ${CHAT}, 333, 'cccccccc')`)).toBe("Curl");
    expect(await post(50)).toMatchObject({ body: "Ho mandato su Telegram il video di Curl.", context: { exercise: "Curl", session: "Upper 1" } });
    // Cambio idea: il testo segue, una didascalia scritta dall'atleta no.
    expect(await one(`select telegram_video_set('${mid}', ${CHAT}, 333, 'aaaaaaaa')`)).toBe("Panca piana");
    expect((await post(50)).body).toBe("Ho mandato su Telegram il video di Panca piana.");
    const mine = await one(`select telegram_video_save(${CHAT}, 333, 51, 'mi fa male la spalla')`);
    await service(`select telegram_video_set('${mine}', ${CHAT}, 333, 'cccccccc')`);
    expect((await post(51)).body).toBe("mi fa male la spalla");
  });
  it("già spuntato nell'app: completa quel post, non ne fa un secondo", async () => {
    await rows("athlete", `insert into messages (care_link_id, sender_id, body, kind, context) select '${link}', '${ids.athlete}', 'Ho mandato su Telegram il video di Squat.', 'post',
      jsonb_build_object('type', 'video', 'exercise', 'Squat', 'session', 'Upper 1', 'day', (now() at time zone 'Europe/Rome')::date::text, 'sets', '100×5')`);
    // Per l'app non manca più niente, ma il bot il video non l'ha ancora visto: lo propone ancora per primo.
    expect((await one(`select telegram_group_videos(${CHAT}, 333)`)).list).toEqual([]);
    expect((await one(`select telegram_video_options(${CHAT}, 333)`)).list[0]).toMatchObject({ name: "Squat", pending: true });
    await service(`select telegram_video_save(${CHAT}, 333, 60, '', '${EX.squat}', '${W}')`);
    const all = (await db.query("select context, telegram_msg from messages where context ->> 'exercise' = 'Squat'")).rows;
    expect(all).toHaveLength(1);
    expect(all[0].context).toMatchObject({ sets: "100×5", telegram: "https://t.me/c/1234567890/60" });
    expect(Number(all[0].telegram_msg)).toBe(60);
  });
});

describe("avvisi nel gruppo", () => {
  it("scheda e appuntamenti: una volta sola, senza titolo; il messaggio personale resta in privato", async () => {
    await db.exec("update notifications set pushed_at = now(), group_at = now(); delete from messages where context ->> 'exercise' = 'Squat'; update telegram_groups set confirmed_at = now() - interval '1 hour', linked_at = now() - interval '1 hour';");
    await db.exec(`insert into notifications (recipient_id, kind, title, body, link, created_at) values
      ('${ids.athlete}', 'program_active', 'Nuova scheda di allenamento', 'Upper', '/allenamento', now()),
      ('${ids.athlete}', 'appointment', 'Promemoria: visita ginocchio', '24/12 alle 18:00', '/?a=1', now()),
      ('${ids.athlete}', 'appointment', 'Appuntamento spostato', 'visita ginocchio · 27/12 alle 09:30 (si ripete)', '/?a=1', now()),
      ('${ids.athlete}', 'checkin_comment', 'Commento sul check-in', 'peso 80', '/report', now());`);
    expect(await one("select avvisi_pending()")).toBe(true);
    const due = await service("select * from telegram_group_due()");
    expect(due.map(d => [d.kind, d.body]).sort()).toEqual([["moved", "27/12 alle 09:30"], ["program", ""], ["reminder", "24/12 alle 18:00"], ["video", ""]]);
    expect(due.find(d => d.kind === "video").exercises).toEqual([{ name: "Squat", film: "di lato" }]);
    expect(JSON.stringify(due)).not.toMatch(/ginocchio|peso/);
    expect(await service("select * from telegram_group_due()")).toHaveLength(0);
    const personal = await service("select title, chat_id, studio from notify_due()");
    expect(personal).toHaveLength(4);
    expect(personal.every(p => Number(p.chat_id) === 333 && p.studio === "Studio Prova")).toBe(true);
    await service("select telegram_mark_sent(array(select id from notify_due()))");
    expect(await one("select avvisi_pending()")).toBe(false);
  });
  it("il messaggio copiato nel gruppo non arriva anche in privato", async () => {
    await rows("coach", `insert into messages (care_link_id, sender_id, body) values ('${link}', '${ids.coach}', 'ciao')`);
    expect((await service("select chat_id from notify_due()"))[0].chat_id).toBeNull();
    await service("select telegram_mark_sent(array(select id from notify_due()))");
  });
  it("il coach spegne le voci; ognuno vede e cambia solo le proprie", async () => {
    await rows("coach", `insert into telegram_settings (professional_id, group_program, group_videos, welcome) values ('${ids.coach}', false, false, 'Ciao')`);
    await db.exec(`delete from telegram_video_reminders; insert into notifications (recipient_id, kind, title, link) values ('${ids.athlete}', 'program_active', 'Nuova', '/allenamento');`);
    expect(await service("select * from telegram_group_due()")).toHaveLength(0);
    expect((await one(`select telegram_group_entry(${CHAT}, 5)`)).welcome).toBe("Ciao");
    for (const who of ["other", "athlete", "stranger"]) expect(await rows(who, "select * from telegram_settings")).toHaveLength(0);
    await rows("other", "update telegram_settings set welcome = 'x'");
    expect((await rows("coach", "select welcome from telegram_settings"))[0].welcome).toBe("Ciao");
    await fails("other", `insert into telegram_settings (professional_id) values ('${ids.coach}')`);
    await fails("athlete", `insert into telegram_settings (professional_id) values ('${ids.athlete}')`);
    await fails("coach", "update telegram_settings set welcome = repeat('x', 501)");
  });
  it("con due percorsi attivi non scrive in nessun gruppo", async () => {
    await db.exec(`delete from telegram_settings; insert into care_links (athlete_id, professional_id) values ('${ids.athlete}', '${ids.other}');`);
    expect(await service("select * from telegram_group_due()")).toHaveLength(0);
    await db.exec(`delete from care_links where professional_id = '${ids.other}'`);
    expect((await service("select kind from telegram_group_due()")).map(d => d.kind).sort()).toEqual(["program", "video"]);
  });
});

describe("riepiloghi", () => {
  it("/oggi: conteggi per atleta e coach, vuoto se la chat non è collegata", async () => {
    const [a] = await one("select telegram_today(333)");
    expect(a).toMatchObject({ coach: false, videos: 1 });
    const [c] = await one("select telegram_today(111)");
    expect(c).toMatchObject({ coach: true, report: null, weeklies: 0 });
    expect(c.videos).toBeGreaterThan(0);
    expect(await one("select telegram_today(987)")).toEqual([]);
    expect(await one("select telegram_chat_studio(333)")).toBe("Studio Prova");
  });
  it("prossimo appuntamento: conta le serie, salta le occorrenze annullate e quelle non condivise", async () => {
    await db.exec(`set timezone = 'UTC';
      insert into appointments (id, professional_id, athlete_id, title, starts_at, shared, repeat) values ('${id("80")}', '${ids.coach}', '${ids.athlete}', 'Call', now() - interval '6 days', true, 'weekly');
      insert into appointments (professional_id, athlete_id, title, starts_at, shared) values ('${ids.coach}', '${ids.athlete}', 'Privato', now() + interval '1 hour', false);`);
    const first = `select at from telegram_appointments('${ids.athlete}', now(), now() + interval '60 days')`;
    const days = async () => (await service(first)).map(r => Math.round((r.at - Date.now()) / 864e5));
    expect((await days()).slice(0, 2)).toEqual([1, 8]);
    expect((await one(`select telegram_group_next(${CHAT}, 333)`)).when).toMatch(/^\d\d\/\d\d alle \d\d:\d\d$/);
    await db.exec(`insert into appointments (professional_id, athlete_id, title, starts_at, shared, series_id, original_start, status)
      select professional_id, athlete_id, title, starts_at + interval '7 days', true, id, starts_at + interval '7 days', 'cancelled' from appointments where id = '${id("80")}'`);
    expect((await days())[0]).toBe(8);
    expect((await service(`select title from telegram_appointments('${ids.coach}', now(), now() + interval '2 days')`))[0].title).toBe("Privato · athlete");
  });
  it("niente di tutto questo si chiama dal browser", async () => {
    for (const sql of [`telegram_video_options(${CHAT}, 333)`, `telegram_video_save(${CHAT}, 333, 1, '')`, "telegram_today(333)", "telegram_group_due()",
      "telegram_group_waiting()", "notify_due()", `telegram_group_entry(${CHAT}, 1)`, `telegram_video_list('${ids.athlete}')`, `telegram_studio('${ids.coach}')`]) {
      await fails("coach", `select * from ${sql}`);
    }
    await fails("coach", "select * from telegram_video_reminders");
  });
});
