// Collegamenti esterni: Telegram, calendario in abbonamento e dati delle app salute.
// Chi vede cosa, cosa può fare solo il servizio (edge functions) e come i dati salute entrano nel check-in.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  stranger: "00000000-0000-0000-0000-00000000000b",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const service = async (sql, params) => {
  await db.exec("set role service_role; select set_config('request.jwt.claim.sub', '', false);");
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const fails = async (key, sql) => {
  let error = null;
  try { await rows(key, sql); } catch (e) { error = e; }
  expect(error).not.toBeNull();
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id = '${ids.coach}';
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['checkin', 'training']);`);
});

describe("collegamenti", () => {
  it("ognuno vede solo i propri collegamenti e non legge impronte e codici", async () => {
    const [{ connection_token: tok }] = await rows("athlete", "select connection_token('calendar')");
    expect(tok).toMatch(/^[0-9a-f]{64}$/);
    expect(await rows("athlete", "select kind from connections")).toEqual([{ kind: "calendar" }]);
    expect(await rows("stranger", "select kind from connections")).toHaveLength(0);
    expect(await rows("coach", "select kind from connections")).toHaveLength(0);
    await fails("athlete", "select token_hash from connections");
    await fails("athlete", "select pair_code from connections");
    await fails("athlete", `insert into connections (user_id, kind) values ('${ids.athlete}', 'health')`);
    await fails("athlete", "update connections set chat_id = 1");
  });

  it("le funzioni di servizio non si chiamano dal browser", async () => {
    await fails("athlete", "select telegram_link('X', 1, 'x')");
    await fails("athlete", "select * from telegram_due()");
    await fails("athlete", "select calendar_feed('x')");
    await fails("athlete", "select health_ingest('x', '[]')");
    await fails("athlete", "select connection_token('telegram')");
  });

  it("scollegare cancella il collegamento solo per sé", async () => {
    await rows("stranger", "delete from connections");
    expect(await rows("athlete", "select kind from connections")).toHaveLength(1);
    await rows("athlete", "delete from connections where kind = 'calendar'");
    expect(await rows("athlete", "select kind from connections")).toHaveLength(0);
  });
});

describe("Telegram", () => {
  let code;
  it("il codice abbina la chat; un codice sbagliato no", async () => {
    [{ telegram_pair_code: code }] = await rows("athlete", "select telegram_pair_code()");
    expect(code).toMatch(/^[0-9A-F]{8}$/);
    expect((await service("select telegram_link('ZZZZZZZZ', 42, 'nave')"))[0].telegram_link).toBeNull();
    expect((await service(`select telegram_link('${code.toLowerCase()}', 42, 'nave')`))[0].telegram_link).toBe("athlete");
    // Il codice si usa una volta sola.
    expect((await service(`select telegram_link('${code}', 99, 'altro')`))[0].telegram_link).toBeNull();
    expect(await rows("athlete", "select kind, label from connections")).toEqual([{ kind: "telegram", label: "@nave" }]);
  });

  it("inoltra solo avvisi arrivati, non letti e nati dopo l'abbinamento, senza il testo", async () => {
    await db.exec(`
      insert into notifications (recipient_id, kind, title, body, link, created_at) values
        ('${ids.athlete}', 'message', 'Vecchio', 'x', '/', now() - interval '1 day'),
        ('${ids.athlete}', 'message', 'Nuovo messaggio da coach', 'peso 80 kg', '/messaggi/1', now() + interval '1 second'),
        ('${ids.athlete}', 'appointment', 'Promemoria futuro', 'x', '/', now() + interval '1 day'),
        ('${ids.coach}', 'message', 'Per il coach', 'x', '/', now() + interval '1 second');`);
    await new Promise(r => setTimeout(r, 1200));
    const due = await service("select * from telegram_due()");
    expect(due.map(d => d.title)).toEqual(["Nuovo messaggio da coach"]);
    expect(Object.keys(due[0]).sort()).toEqual(["chat_id", "id", "link", "title"]);
    expect(Number(due[0].chat_id)).toBe(42);
    await service("select telegram_mark_sent($1)", [[due[0].id]]);
    expect(await service("select * from telegram_due()")).toHaveLength(0);
  });

  it("/stop scollega la chat", async () => {
    expect((await service("select telegram_unlink(42)"))[0].telegram_unlink).toBe(1);
    expect(await rows("athlete", "select kind from connections")).toHaveLength(0);
  });
});

describe("calendario in abbonamento", () => {
  it("il coach vede i propri appuntamenti senza nomi né note; l'atleta solo quelli condivisi", async () => {
    const [{ id: series }] = await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, repeat, remind_min)
      values ('${ids.athlete}', 'Check, settimanale', '2026-12-07 17:00+01', true, 'weekly', 30) returning id`);
    await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, series_id, original_start, status)
      values ('${ids.athlete}', 'Check, settimanale', '2026-12-14 17:00+01', true, '${series}', '2026-12-14 17:00+01', 'cancelled')`);
    await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, series_id, original_start)
      values ('${ids.athlete}', 'Check, settimanale', '2026-12-22 18:00+01', true, '${series}', '2026-12-21 17:00+01')`);
    await rows("coach", `insert into appointments (athlete_id, title, starts_at) values ('${ids.athlete}', 'Preparare la scheda', now() + interval '1 day')`);

    const [{ connection_token: coachTok }] = await rows("coach", "select connection_token('calendar')");
    const [{ connection_token: athTok }] = await rows("athlete", "select connection_token('calendar')");
    const coachIcs = (await service("select calendar_feed($1) f", [coachTok]))[0].f;
    const athIcs = (await service("select calendar_feed($1) f", [athTok]))[0].f;

    expect(coachIcs).toMatch(/^BEGIN:VCALENDAR\r\n/);
    expect(coachIcs).toContain("SUMMARY:Check\\, settimanale\r\n");
    expect(coachIcs).toContain("SUMMARY:Preparare la scheda\r\n");
    expect(coachIcs).not.toContain("athlete");
    expect(coachIcs).not.toMatch(/DESCRIPTION:(?!Promemoria)/);
    expect(coachIcs).toContain("RRULE:FREQ=WEEKLY");
    expect(coachIcs).toContain("EXDATE:20261214T160000Z");
    expect(coachIcs).toContain("EXDATE:20261221T160000Z");
    expect(coachIcs).toContain("DTSTART:20261222T170000Z");
    expect(coachIcs).toContain("TRIGGER:-PT30M");
    expect(athIcs).toContain("SUMMARY:Check\\, settimanale\r\n");
    expect(athIcs).not.toContain("Preparare la scheda");
    expect((await service("select calendar_feed('sbagliato') f"))[0].f).toBeNull();
  });

  it("un'occorrenza resa privata sparisce dal calendario dell'atleta, una condivisa di una serie privata compare", async () => {
    const [{ id: series }] = await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, repeat)
      values ('${ids.athlete}', 'Serie condivisa', '2026-12-08 09:00+01', true, 'weekly') returning id`);
    await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, series_id, original_start)
      values ('${ids.athlete}', 'Occorrenza privata', '2026-12-15 09:00+01', false, '${series}', '2026-12-15 09:00+01')`);
    const [{ id: priv }] = await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, repeat)
      values ('${ids.athlete}', 'Serie privata', '2026-12-09 10:00+01', false, 'weekly') returning id`);
    await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, series_id, original_start)
      values ('${ids.athlete}', 'Occorrenza condivisa', '2026-12-16 11:00+01', true, '${priv}', '2026-12-16 10:00+01')`);
    const [{ connection_token: athTok }] = await rows("athlete", "select connection_token('calendar')");
    const [{ connection_token: coachTok }] = await rows("coach", "select connection_token('calendar')");
    const ath = (await service("select calendar_feed($1) f", [athTok]))[0].f;
    const coach = (await service("select calendar_feed($1) f", [coachTok]))[0].f;
    expect(ath).toContain("SUMMARY:Serie condivisa");
    expect(ath).toContain("EXDATE:20261215T080000Z");
    expect(ath).not.toContain("Occorrenza privata");
    expect(ath).not.toContain("Serie privata");
    expect(ath).toContain("SUMMARY:Occorrenza condivisa");
    expect(coach).toContain("Occorrenza privata");
    expect(coach).toContain("Serie privata");
  });

  it("rigenerare il link spegne quello vecchio", async () => {
    const [{ connection_token: a }] = await rows("athlete", "select connection_token('calendar')");
    const [{ connection_token: b }] = await rows("athlete", "select connection_token('calendar')");
    expect((await service("select calendar_feed($1) f", [a]))[0].f).toBeNull();
    expect((await service("select calendar_feed($1) f", [b]))[0].f).toContain("BEGIN:VCALENDAR");
  });
});

describe("dati delle app salute", () => {
  let tok;
  const ingest = async samples => (await service("select health_ingest($1, $2) n", [tok, JSON.stringify(samples)]))[0].n;

  it("salva i campioni, scarta i valori fuori scala e porta passi, peso e sonno nel check-in", async () => {
    [{ connection_token: tok }] = await rows("athlete", "select connection_token('health')");
    const n = await ingest([
      { metric: "steps", value: 3000, at: "2026-12-05T08:00:00+01:00", day: "2026-12-05", source: "health_connect" },
      { metric: "steps", value: 4500, at: "2026-12-05T12:00:00+01:00", day: "2026-12-05", source: "health_connect" },
      { metric: "weight", value: 81.24, at: "2026-12-05T07:10:00+01:00", day: "2026-12-05", source: "health_connect" },
      { metric: "weight", value: 82, at: "2026-12-05T21:00:00+01:00", day: "2026-12-05", source: "health_connect" },
      { metric: "sleep_hours", value: 7.25, at: "2026-12-05T06:45:00+01:00", day: "2026-12-05", source: "health_connect" },
      { metric: "resting_hr", value: 52, at: "2026-12-05T06:45:00+01:00", day: "2026-12-05", source: "health_connect" },
      { metric: "steps", value: 999999, at: "2026-12-05T13:00:00+01:00", day: "2026-12-05", source: "health_connect" },
      { metric: "glucose", value: 90, at: "2026-12-05T13:00:00+01:00", day: "2026-12-05", source: "health_connect" },
    ]);
    expect(n).toBe(6);
    const daily = await rows("athlete", "select metric, value::float v from health_daily order by metric");
    expect(daily).toEqual([
      { metric: "resting_hr", v: 52 }, { metric: "sleep_hours", v: 7.25 }, { metric: "steps", v: 7500 }, { metric: "weight", v: 81.2 },
    ]);
    const entries = await rows("athlete", `select moment, "values" from daily_entries where day = '2026-12-05' order by moment`);
    expect(entries.find(e => e.moment === "evening").values.steps).toEqual({ v: 7500, source: "health", edited: false });
    expect(entries.find(e => e.moment === "morning").values.weight).toEqual({ v: 81.2, source: "health", edited: false });
    expect(entries.find(e => e.moment === "morning").values.sleep_hours.v).toBe(7.25);
  });

  it("reinviare gli stessi campioni non crea doppioni", async () => {
    await ingest([{ metric: "steps", value: 3000, at: "2026-12-05T08:00:00+01:00", day: "2026-12-05", source: "health_connect" }]);
    expect((await rows("athlete", "select value::float v from health_daily where metric = 'steps'"))[0].v).toBe(7500);
  });

  it("un valore scritto a mano dall'atleta non viene sovrascritto", async () => {
    await rows("athlete", `update daily_entries set "values" = jsonb_set("values", '{weight}', '{"v": 80, "source": "manual", "edited": false}')
      where day = '2026-12-05' and moment = 'morning'`);
    await ingest([{ metric: "weight", value: 79, at: "2026-12-05T06:00:00+01:00", day: "2026-12-05", source: "health_connect" }]);
    const [e] = await rows("athlete", `select "values" from daily_entries where day = '2026-12-05' and moment = 'morning'`);
    expect(e.values.weight.v).toBe(80);
  });

  it("il coach con il modulo check-in li legge, un estraneo no; una chiave sbagliata non scrive", async () => {
    expect(await rows("coach", "select metric from health_daily")).toHaveLength(4);
    expect(await rows("stranger", "select metric from health_daily")).toHaveLength(0);
    expect(await rows("stranger", "select metric from health_samples")).toHaveLength(0);
    expect((await service("select health_ingest('sbagliata', '[]') n"))[0].n).toBeNull();
    await fails("athlete", `insert into health_samples (athlete_id, metric, source, recorded_at, day, value)
      values ('${ids.athlete}', 'steps', 'x', now(), current_date, 1)`);
  });

  // Revisione 5/12 sera: al massimo 120 invii l'ora per chiave.
  it("una chiave che manda troppo viene fermata", async () => {
    const [{ connection_token: t2 }] = await rows("athlete", "select connection_token('health')");
    for (let i = 0; i < 120; i++) await service("select health_ingest($1, '[]')", [t2]);
    let error = null;
    try { await service("select health_ingest($1, '[]')", [t2]); } catch (e) { error = e; }
    expect(String(error?.message)).toMatch(/Troppi invii/);
  });
});
