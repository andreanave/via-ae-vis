// Agenda del coach: appuntamenti propri, condivisi con l'atleta, spostati e annullati (anche una sola occorrenza).
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  other: "00000000-0000-0000-0000-00000000000f",
  stranger: "00000000-0000-0000-0000-00000000000b",
};
let db;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const notes = async key => rows(key, "select title, body from notifications where kind = 'appointment' order by created_at, title");

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.other}');
    insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['training']);`);
});

describe("appuntamenti", () => {
  let solo, shared, series;
  it("il coach crea un appuntamento solo suo: l'atleta non lo vede e non riceve avvisi", async () => {
    [{ id: solo }] = await rows("coach", `insert into appointments (athlete_id, title, starts_at) values ('${ids.athlete}', 'Preparare il check', now() + interval '2 days') returning id`);
    expect(await rows("athlete", "select id from appointments")).toHaveLength(0);
    expect(await notes("athlete")).toHaveLength(0);
  });

  it("condiviso: l'atleta lo vede e riceve l'avviso; il promemoria arriva all'ora giusta", async () => {
    [{ id: shared }] = await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, remind_min)
      values ('${ids.athlete}', 'Check settimanale', now() + interval '3 days', true, 60) returning id`);
    expect(await rows("athlete", "select title from appointments")).toEqual([{ title: "Check settimanale" }]);
    expect((await notes("athlete")).map(n => n.title)).toEqual(["Nuovo appuntamento"]);
    // Il promemoria esiste ma è nel futuro: non si vede ancora.
    expect((await db.query("select count(*)::int n from notifications where title = 'Promemoria: Check settimanale'")).rows[0].n).toBe(2);
  });

  it("spostarlo avvisa l'atleta e rifà i promemoria; annullarlo avvisa e li toglie", async () => {
    await rows("coach", `update appointments set starts_at = starts_at + interval '1 day' where id = '${shared}'`);
    expect((await notes("athlete")).map(n => n.title)).toContain("Appuntamento spostato");
    expect((await db.query("select count(*)::int n from notifications where title like 'Promemoria:%'")).rows[0].n).toBe(2);
    await rows("coach", `update appointments set status = 'cancelled' where id = '${shared}'`);
    expect((await notes("athlete")).map(n => n.title)).toContain("Appuntamento annullato");
    expect((await db.query("select count(*)::int n from notifications where title like 'Promemoria:%'")).rows[0].n).toBe(0);
  });

  it("una sola occorrenza di una serie si sposta o si annulla con un'eccezione", async () => {
    [{ id: series }] = await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, repeat)
      values ('${ids.athlete}', 'Check del lunedì', '2026-12-07 17:00+01', true, 'weekly') returning id`);
    await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, series_id, original_start)
      values ('${ids.athlete}', 'Check del lunedì', '2026-12-15 18:00+01', true, '${series}', '2026-12-14 17:00+01')`);
    await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared, series_id, original_start, status)
      values ('${ids.athlete}', 'Check del lunedì', '2026-12-21 17:00+01', true, '${series}', '2026-12-21 17:00+01', 'cancelled')`);
    const titles = (await notes("athlete")).map(n => n.title);
    expect(titles.filter(t => t === "Appuntamento spostato")).toHaveLength(2);
    expect(titles.filter(t => t === "Appuntamento annullato")).toHaveLength(2);
    expect(await rows("athlete", `select id from appointments where series_id = '${series}'`)).toHaveLength(2);
    await expect(rows("coach", `insert into appointments (athlete_id, title, starts_at, series_id, original_start)
      values ('${ids.athlete}', 'Doppia', now(), '${series}', '2026-12-14 17:00+01')`)).rejects.toThrow();
  });

  it("altri professionisti e atleti non vedono né modificano; non si fissa con un atleta non seguito", async () => {
    expect(await rows("other", "select id from appointments")).toHaveLength(0);
    expect(await rows("stranger", "select id from appointments")).toHaveLength(0);
    await rows("other", `update appointments set title = 'x'`);
    await rows("athlete", `update appointments set title = 'x'`);
    expect(await rows("coach", "select id from appointments where title = 'x'")).toHaveLength(0);
    await expect(rows("other", `insert into appointments (athlete_id, title, starts_at) values ('${ids.athlete}', 'y', now())`)).rejects.toThrow();
    await expect(rows("coach", `insert into appointments (athlete_id, title, starts_at, shared) values (null, 'z', now(), true)`)).rejects.toThrow();
    await expect(rows("athlete", `insert into notifications (recipient_id, kind, title) values ('${ids.coach}', 'appointment', 'f')`)).rejects.toThrow();
  });

  it("cancellare un condiviso futuro avvisa l'atleta", async () => {
    const [{ id }] = await rows("coach", `insert into appointments (athlete_id, title, starts_at, shared) values ('${ids.athlete}', 'Da togliere', now() + interval '1 day', true) returning id`);
    await rows("coach", `delete from appointments where id = '${id}'`);
    expect((await notes("athlete")).some(n => n.title === "Appuntamento annullato" && n.body.startsWith("Da togliere"))).toBe(true);
    expect(solo).toBeTruthy();
  });
});
