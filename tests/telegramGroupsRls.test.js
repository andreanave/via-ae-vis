// Gruppi Telegram coach-atleta: collegamento con codice solo dal coach giusto, avvisi dell'atleta nel gruppo.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  other: "00000000-0000-0000-0000-00000000000f",
  stranger: "00000000-0000-0000-0000-00000000000b",
};
let db, link;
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
const linkPrivate = async (key, chat) => {
  const [{ telegram_pair_code: code }] = await rows(key, "select telegram_pair_code()");
  await service(`select telegram_link('${code}', ${chat}, '${key}')`);
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.other}');`);
  [{ id: link }] = (await db.query(`insert into care_links (athlete_id, professional_id) values ('${ids.athlete}', '${ids.coach}') returning id`)).rows;
  await linkPrivate("coach", 111);
  await linkPrivate("other", 222);
  await linkPrivate("athlete", 333);
});

describe("gruppi Telegram", () => {
  let code;
  it("il codice lo crea solo il coach dell'atleta", async () => {
    await fails("athlete", `select telegram_group_code('${link}')`);
    await fails("other", `select telegram_group_code('${link}')`);
    [{ telegram_group_code: code }] = await rows("coach", `select telegram_group_code('${link}')`);
    expect(code).toMatch(/^[0-9A-F]{8}$/);
  });

  it("nel gruppo vale solo se lo scrive il coach giusto", async () => {
    expect((await service(`select telegram_group_link('ZZZZ0000', -100, 'Gruppo', 111) r`))[0].r).toBe("codice");
    expect((await service(`select telegram_group_link('${code}', -100, 'Gruppo', 222) r`))[0].r).toBe("coach");
    // Il codice si consuma alla prima prova: dopo un tentativo sbagliato non vale più nemmeno per il coach.
    expect((await service(`select telegram_group_link('${code}', -100, 'Gruppo', 111) r`))[0].r).toBe("codice");
    [{ telegram_group_code: code }] = await rows("coach", `select telegram_group_code('${link}')`);
    expect((await service(`select telegram_group_link('${code}', -100, 'Atleta e coach', 111) r`))[0].r).toBe("ok");
    expect((await service("select telegram_group_is_coach(-100, 111) a, telegram_group_is_coach(-100, 333) b"))[0]).toEqual({ a: true, b: false });
  });

  it("il gruppo riceve avvisi solo dopo la conferma del coach nell'app", async () => {
    expect((await rows("coach", "select confirmed_at from telegram_groups"))[0].confirmed_at).toBeNull();
    await fails("athlete", `select telegram_group_confirm('${link}')`);
    await fails("other", `select telegram_group_confirm('${link}')`);
    await rows("coach", `select telegram_group_confirm('${link}')`);
    expect((await rows("coach", "select confirmed_at from telegram_groups"))[0].confirmed_at).not.toBeNull();
  });

  it("dopo 5 codici sbagliati il gruppo deve aspettare", async () => {
    for (let i = 0; i < 5; i++) await service(`select telegram_group_link('BAD0000${i}', -900, 'X', 111)`);
    expect((await service(`select telegram_group_link('BAD00009', -900, 'X', 111) r`))[0].r).toBe("troppi");
  });

  it("atleta e coach vedono il gruppo collegato, gli altri no; id e codici non si leggono", async () => {
    expect(await rows("athlete", "select title from telegram_groups")).toEqual([{ title: "Atleta e coach" }]);
    expect(await rows("coach", "select title from telegram_groups")).toHaveLength(1);
    expect(await rows("other", "select title from telegram_groups")).toHaveLength(0);
    expect(await rows("stranger", "select title from telegram_groups")).toHaveLength(0);
    await fails("coach", "select chat_id from telegram_groups");
    await fails("coach", "select * from notify_due()");
    await fails("coach", "select telegram_group_link('x', 1, 'x', 1)");
  });

  it("gli avvisi dell'atleta vanno nel gruppo al posto della chat privata; quelli del coach in privato", async () => {
    await db.exec(`insert into notifications (recipient_id, kind, title, link, created_at) values
      ('${ids.athlete}', 'program_active', 'Nuovo programma', '/allenamento', now() + interval '1 second'),
      ('${ids.coach}', 'message', 'Messaggio da athlete', '/messaggi', now() + interval '1 second');`);
    await new Promise(r => setTimeout(r, 1200));
    const due = await service("select title, chat_id, group_chat from notify_due() order by title");
    expect(due.map(d => [d.title, Number(d.chat_id), d.group_chat])).toEqual([["Messaggio da athlete", 111, false], ["Nuovo programma", -100, true]]);
    expect((await service("select avvisi_pending() p"))[0].p).toBe(true);
  });

  it("il gruppo diventato supergruppo cambia id; tolto il bot, si scollega", async () => {
    await service("select telegram_group_migrate(-100, -100123)");
    expect((await service("select telegram_group_is_coach(-100123, 111) a"))[0].a).toBe(true);
    expect((await service("select telegram_group_unlink(-100123) n"))[0].n).toBe(1);
    expect(await rows("athlete", "select title from telegram_groups")).toHaveLength(0);
  });

  it("coach e atleta possono scollegare il gruppo dall'app, gli altri no", async () => {
    [{ telegram_group_code: code }] = await rows("coach", `select telegram_group_code('${link}')`);
    await service(`select telegram_group_link('${code}', -200, 'Gruppo', 111)`);
    await rows("other", "delete from telegram_groups");
    expect(await rows("coach", "select title from telegram_groups")).toHaveLength(1);
    await rows("athlete", "delete from telegram_groups");
    expect(await rows("coach", "select title from telegram_groups")).toHaveLength(0);
  });

  it("con due percorsi attivi gli avvisi non vanno in nessun gruppo", async () => {
    [{ telegram_group_code: code }] = await rows("coach", `select telegram_group_code('${link}')`);
    await service(`select telegram_group_link('${code}', -300, 'Gruppo', 111)`);
    await rows("coach", `select telegram_group_confirm('${link}')`);
    await db.exec(`insert into care_links (athlete_id, professional_id) values ('${ids.athlete}', '${ids.other}');
      update notifications set pushed_at = now();
      insert into notifications (recipient_id, kind, title, link, created_at) values ('${ids.athlete}', 'message', 'Da altro coach', '/messaggi', now() + interval '1 second');`);
    await new Promise(r => setTimeout(r, 1200));
    const due = await service("select chat_id, group_chat from notify_due()");
    expect(due.map(d => [Number(d.chat_id), d.group_chat])).toEqual([[333, false]]);
  });
});

describe("gruppo in specchio con la chat", () => {
  it("i messaggi passano nei due sensi solo con il gruppo confermato, senza contesto, con le risposte", async () => {
    // Un solo percorso attivo e un gruppo nuovo.
    await db.exec(`delete from care_links where professional_id = '${ids.other}'; delete from telegram_groups;`);
    const [{ telegram_group_code: code }] = await rows("coach", `select telegram_group_code('${link}')`);
    await service(`select telegram_group_link('${code}', -500, 'Specchio', 111)`);
    // Non confermato: niente passa.
    await rows("athlete", `insert into messages (care_link_id, sender_id, body) values ('${link}', '${ids.athlete}', 'prima della conferma')`);
    expect(await service("select * from telegram_outbox_due()")).toHaveLength(0);
    expect((await service("select telegram_group_message(-500, 333, 'ciao', 1) r"))[0].r).toBe("gruppo");
    await rows("coach", `select telegram_group_confirm('${link}')`);
    // Confermato dal coach ma senza il consenso dell'atleta: ancora niente.
    await rows("athlete", `insert into messages (care_link_id, sender_id, body) values ('${link}', '${ids.athlete}', 'prima del consenso')`);
    expect(await service("select * from telegram_outbox_due()")).toHaveLength(0);
    await fails("coach", `select telegram_group_mirror('${link}', true)`);
    await fails("other", `select telegram_group_mirror('${link}', true)`);
    await rows("athlete", `select telegram_group_mirror('${link}', true)`);

    // App -> gruppo: anche un post, ma solo il testo; l'app non può fingersi Telegram.
    await rows("athlete", `insert into messages (care_link_id, sender_id, body, source, telegram_msg) values ('${link}', '${ids.athlete}', 'Ho finito la panca', 'telegram', 99)`);
    await rows("athlete", `insert into messages (care_link_id, sender_id, body, kind, context) values ('${link}', '${ids.athlete}', 'Guarda le serie', 'post', '{"type":"exercise","sets":"80x8"}')`);
    expect(await rows("athlete", "select source, telegram_msg from messages where body = 'Ho finito la panca'")).toEqual([{ source: "app", telegram_msg: null }]);
    await fails("athlete", "select * from telegram_outbox_due()");
    await fails("athlete", "select * from telegram_outbox");
    const out = await service("select * from telegram_outbox_due()");
    expect(out.map(o => [o.body, o.kind, Number(o.chat_id), o.sender])).toEqual([["Ho finito la panca", "chat", -500, "athlete"], ["Guarda le serie", "post", -500, "athlete"]]);
    expect(JSON.stringify(out)).not.toMatch(/80x8/);
    expect(await service("select * from telegram_outbox_due()")).toHaveLength(0);
    await service("select telegram_outbox_done($1, 7001)", [out[0].message_id]);

    // Gruppo -> app: il coach risponde nel gruppo al messaggio dell'atleta.
    await fails("coach", "select telegram_group_message(-500, 111, 'x', 2)");
    expect((await service("select telegram_group_message(-500, 111, 'Bravo, aumenta di 2,5', 8001, 7001) r"))[0].r).toBe("ok");
    expect((await service("select telegram_group_message(-500, 111, 'Bravo, aumenta di 2,5', 8001, 7001) r"))[0].r).toBe("ok"); // ripetuto: una volta sola
    expect((await service("select telegram_group_message(-500, 999, 'chi sono?', 8002) r"))[0].r).toBe("sconosciuto");
    const got = await rows("athlete", "select m.body, m.sender_id, m.source, p.body parent from messages m left join messages p on p.id = m.reply_to where m.source = 'telegram'");
    expect(got).toEqual([{ body: "Bravo, aumenta di 2,5", sender_id: ids.coach, source: "telegram", parent: "Ho finito la panca" }]);
    // Non torna indietro nel gruppo, e l'atleta non riceve un secondo avviso Telegram per lo stesso messaggio.
    expect(await service("select * from telegram_outbox_due()")).toHaveLength(0);
    expect(await rows("athlete", "select pushed_at is not null p from notifications where kind = 'message' and read_at is null order by created_at desc limit 1")).toEqual([{ p: true }]);
  });

  it("tolto il consenso o cambiato il gruppo, quello in coda non parte", async () => {
    await rows("athlete", `insert into messages (care_link_id, sender_id, body) values ('${link}', '${ids.athlete}', 'in coda')`);
    await rows("athlete", `select telegram_group_mirror('${link}', false)`);
    expect(await service("select * from telegram_outbox_due()")).toHaveLength(0);
    await rows("athlete", `select telegram_group_mirror('${link}', true)`);
    await rows("athlete", `insert into messages (care_link_id, sender_id, body) values ('${link}', '${ids.athlete}', 'poi cambia gruppo')`);
    // Il gruppo viene ricollegato a un'altra chat prima dell'invio: il consenso non vale più per quella.
    await db.exec("update telegram_groups set chat_id = -600 where chat_id = -500");
    expect(await service("select * from telegram_outbox_due()")).toHaveLength(0);
    expect((await service("select telegram_group_message(-600, 333, 'ciao', 9001) r"))[0].r).toBe("gruppo");
    // Supergruppo (stesso gruppo, nuovo id): il consenso resta.
    await rows("athlete", `select telegram_group_mirror('${link}', true)`);
    await service("select telegram_group_migrate(-600, -700)");
    await rows("athlete", `insert into messages (care_link_id, sender_id, body) values ('${link}', '${ids.athlete}', 'nel supergruppo')`);
    expect((await service("select * from telegram_outbox_due()")).map(o => [o.body, Number(o.chat_id)])).toEqual([["nel supergruppo", -700]]);
  });
});
