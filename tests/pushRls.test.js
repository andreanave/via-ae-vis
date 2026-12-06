// Notifiche push: iscrizioni per dispositivo, coda degli avvisi (push + Telegram) e fine recupero programmata.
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
const KEY = "B".repeat(87);
const AUTH = "a".repeat(22);
const subscribe = (key, ep) => rows(key, `select push_subscribe('${ep}', '${KEY}', '${AUTH}', 'iPhone')`);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
});

describe("iscrizioni push", () => {
  it("ognuno vede e toglie solo i propri dispositivi; le chiavi non si rileggono", async () => {
    await subscribe("athlete", "https://web.push.apple.com/uno");
    expect(await rows("athlete", "select endpoint from push_subscriptions")).toEqual([{ endpoint: "https://web.push.apple.com/uno" }]);
    expect(await rows("stranger", "select endpoint from push_subscriptions")).toHaveLength(0);
    await fails("athlete", "select p256dh from push_subscriptions");
    await fails("athlete", `insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${ids.athlete}', 'https://x', '${KEY}', '${AUTH}')`);
    await rows("stranger", "delete from push_subscriptions");
    expect(await rows("athlete", "select endpoint from push_subscriptions")).toHaveLength(1);
  });

  it("lo stesso dispositivo passa a chi entra con un altro account", async () => {
    await subscribe("coach", "https://web.push.apple.com/uno");
    expect(await rows("athlete", "select endpoint from push_subscriptions")).toHaveLength(0);
    expect(await rows("coach", "select endpoint from push_subscriptions")).toHaveLength(1);
    await subscribe("athlete", "https://web.push.apple.com/uno");
  });

  // Revisione 5/12 sera: solo servizi di notifica veri, e il passaggio di account richiede le stesse chiavi.
  it("rifiuta indirizzi che non sono servizi di notifica e il passaggio senza le chiavi del dispositivo", async () => {
    await fails("athlete", "select push_subscribe('https://esempio.it/x', '" + KEY + "', '" + AUTH + "')");
    await fails("athlete", "select push_subscribe('http://fcm.googleapis.com/x', '" + KEY + "', '" + AUTH + "')");
    await fails("athlete", "select push_subscribe('https://fcm.googleapis.com.esempio.it/x', '" + KEY + "', '" + AUTH + "')");
    await fails("coach", "select push_subscribe('https://web.push.apple.com/uno', '" + "C".repeat(87) + "', '" + AUTH + "')");
    expect(await rows("athlete", "select endpoint from push_subscriptions")).toHaveLength(1);
    await subscribe("athlete", "https://fcm.googleapis.com/fcm/send/due");
    expect(await rows("athlete", "select endpoint from push_subscriptions")).toHaveLength(2);
    await rows("athlete", "delete from push_subscriptions where endpoint like '%/due'");
  });

  it("le funzioni di servizio non si chiamano dal browser", async () => {
    await fails("athlete", "select * from notify_due()");
    await fails("athlete", "select * from rest_push_due()");
    await fails("athlete", "select avvisi_pending()");
    await fails("athlete", "select push_result('{}', '{}')");
    await fails("athlete", "select * from scheduled_pushes");
    await fails("athlete", "select * from service_tokens");
    await fails("athlete", "select avvisi_token()");
    await fails("athlete", "select avvisi_token_ok('x')");
  });
});

describe("coda degli avvisi", () => {
  it("manda gli avvisi nuovi ai dispositivi iscritti prima dell'avviso, solo una volta", async () => {
    expect((await service("select avvisi_pending() p"))[0].p).toBe(false);
    await db.exec(`insert into notifications (recipient_id, kind, title, body, link, created_at) values
      ('${ids.athlete}', 'message', 'Nuovo messaggio da coach', 'peso 80', '/messaggi/1', now() + interval '1 second'),
      ('${ids.stranger}', 'message', 'Senza canali', 'x', '/', now() + interval '1 second'),
      ('${ids.athlete}', 'message', 'Troppo vecchio', 'x', '/', now() - interval '2 hours');`);
    await new Promise(r => setTimeout(r, 1200));
    expect((await service("select avvisi_pending() p"))[0].p).toBe(true);
    const due = await service("select * from notify_due()");
    const mine = due.find(d => d.title === "Nuovo messaggio da coach");
    expect(mine.chat_id).toBeNull();
    expect(mine.subs).toEqual([{ endpoint: "https://web.push.apple.com/uno", p256dh: KEY, auth: AUTH }]);
    expect(due.map(d => d.title)).not.toContain("Troppo vecchio");
    await service("select telegram_mark_sent($1)", [due.map(d => d.id)]);
    expect(await service("select * from notify_due()")).toHaveLength(0);
    expect((await service("select avvisi_pending() p"))[0].p).toBe(false);
  });

  it("un servizio push che risponde 'non esiste più' toglie l'iscrizione", async () => {
    await subscribe("athlete", "https://fcm.googleapis.com/due");
    await service("select push_result($1, $2)", [["https://web.push.apple.com/uno"], ["https://fcm.googleapis.com/due"]]);
    expect((await rows("athlete", "select endpoint, last_ok_at is not null ok from push_subscriptions"))).toEqual([{ endpoint: "https://web.push.apple.com/uno", ok: true }]);
  });
});

describe("fine recupero", () => {
  it("si programma, si sposta, parte all'ora giusta una volta sola, si annulla", async () => {
    await rows("athlete", "select rest_push_schedule(now() + interval '90 seconds', 'Recupero finito', 'Tocca a te: panca 4x8', '/allenamento')");
    await rows("athlete", "select rest_push_schedule(now() + interval '1 second', 'Recupero finito', 'Tocca a te: panca 4x8', '/allenamento')");
    expect(await service("select * from rest_push_due()")).toHaveLength(0);
    await new Promise(r => setTimeout(r, 1200));
    const due = await service("select * from rest_push_due()");
    expect(due).toHaveLength(1);
    expect(due[0].body).toBe("Tocca a te: panca 4x8");
    expect(due[0].subs).toHaveLength(1);
    expect(await service("select * from rest_push_due()")).toHaveLength(0);
    await rows("athlete", "select rest_push_schedule(now() + interval '60 seconds', 'Recupero finito')");
    await rows("athlete", "select rest_push_cancel()");
    expect((await db.query("select count(*)::int n from scheduled_pushes")).rows[0].n).toBe(0);
    await fails("athlete", "select rest_push_schedule(now() + interval '3 hours', 'x')");
  });
});

describe("integratori all'ora", () => {
  // Un solo istante di partenza: con Date.now() per voce, due voci "alla stessa ora" potevano
  // differire di 1 ms e finire in due gruppi (test instabile in CI).
  const items = secs => { const t0 = Date.now(); return JSON.stringify(secs.map(([key, s]) => ({ day: new Date(t0).toISOString().slice(0, 10), key, due: new Date(t0 + s * 1000).toISOString() }))); };
  it("si sincronizzano, partono all'ora raggruppati, saltano quelli presi, una volta sola", async () => {
    await rows("athlete", `select supplement_push_sync('${items([["Omega 3", 1], ["Magnesio", 1], ["Creatina", 1], ["Vitamina D", 3600]])}'::jsonb)`);
    // Riscrivere sostituisce gli orari futuri.
    await rows("athlete", `select supplement_push_sync('${items([["Omega 3", 1], ["Magnesio", 1], ["Creatina#2", 1]])}'::jsonb)`);
    expect(await rows("athlete", "select item_key from supplement_pushes order by item_key")).toHaveLength(3);
    expect(await rows("stranger", "select item_key from supplement_pushes")).toHaveLength(0);
    await fails("athlete", "select * from supplement_push_due()");
    await fails("athlete", `insert into supplement_pushes (user_id, day, due_at, item_key) values ('${ids.athlete}', current_date, now(), 'x')`);
    // La creatina è già presa intera (poi divisa: la parte 2 è coperta, revisione 6/12).
    await as("athlete", () => db.query("insert into meal_logs (athlete_id, day, kind, item_key, item_name) values ($1, current_date, 'supplement', 'Creatina', 'Creatina')", [ids.athlete]));
    expect(await service("select * from supplement_push_due()")).toHaveLength(0);
    await new Promise(r => setTimeout(r, 1200));
    expect((await service("select avvisi_pending() p"))[0].p).toBe(true);
    const due = await service("select * from supplement_push_due()");
    expect(due).toHaveLength(1);
    expect(due[0].title).toBe("2 integratori da prendere");
    expect(due[0].body).not.toMatch(/Omega|Magnesio/);
    expect(due[0].subs).toHaveLength(1);
    expect(await service("select * from supplement_push_due()")).toHaveLength(0);
    await fails("athlete", `select supplement_push_sync('"no"'::jsonb)`);
  });
});
