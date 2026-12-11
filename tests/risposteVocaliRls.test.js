// Nave 11/12: risposte salvate del coach (solo sue) e vocali in chat (file nella cartella della conversazione).
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  athlete: "00000000-0000-0000-0000-00000000000a",
  coach: "00000000-0000-0000-0000-00000000000c",
  coach2: "00000000-0000-0000-0000-00000000000d",
  other: "00000000-0000-0000-0000-00000000000f",
  master: "00000000-0000-0000-0000-0000000000ff",
};
const email = key => `${key}@test.local`;
let db, link, link2, closed;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${email(key)}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const uuid = n => `11111111-1111-1111-1111-${String(n).padStart(12, "0")}`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email(key), JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.coach2}');
    update profiles set is_master = true where id = '${ids.master}';`);
  [{ id: link }] = (await db.query(`insert into care_links (athlete_id, professional_id, modules) values ('${ids.athlete}', '${ids.coach}', array['training','checkin']) returning id`)).rows;
  [{ id: link2 }] = (await db.query(`insert into care_links (athlete_id, professional_id, modules) values ('${ids.other}', '${ids.coach2}', array['training']) returning id`)).rows;
  [{ id: closed }] = (await db.query(`insert into care_links (athlete_id, professional_id, modules, status) values ('${ids.athlete}', '${ids.coach2}', array['checkin'], 'ended') returning id`)).rows;
});

describe("risposte salvate", () => {
  it("il coach salva, usa e corregge le proprie risposte", async () => {
    await rows("coach", "insert into saved_replies (title, body) values ('Ottimo', 'Ottimo lavoro {nome}, continua così!')");
    await rows("coach", "update saved_replies set uses = uses + 1, body = 'Ottimo lavoro {nome}!'");
    expect(await rows("coach", "select title, body, uses from saved_replies")).toEqual([{ title: "Ottimo", body: "Ottimo lavoro {nome}!", uses: 1 }]);
  });

  it("nessun altro le vede: né l'altro coach, né l'atleta, né il master", async () => {
    expect(await rows("coach2", "select id from saved_replies")).toEqual([]);
    expect(await rows("athlete", "select id from saved_replies")).toEqual([]);
    expect(await rows("master", "select id from saved_replies")).toEqual([]);
    await rows("coach2", "update saved_replies set body = 'x'");
    await rows("coach2", "delete from saved_replies");
    expect(await rows("coach", "select body from saved_replies")).toEqual([{ body: "Ottimo lavoro {nome}!" }]);
  });

  it("non si scrivono a nome di un altro, e l'atleta non ne crea", async () => {
    await expect(rows("coach2", `insert into saved_replies (owner_id, body) values ('${ids.coach}', 'x')`)).rejects.toThrow();
    await expect(rows("athlete", "insert into saved_replies (body) values ('x')")).rejects.toThrow();
    await expect(rows("coach", `update saved_replies set owner_id = '${ids.coach2}'`)).rejects.toThrow();
  });

  it("il coach cancella le sue", async () => {
    await rows("coach", "delete from saved_replies");
    expect(await rows("coach", "select id from saved_replies")).toEqual([]);
  });
});

describe("vocali in chat", () => {
  it("chi è nella conversazione carica il file nella sua cartella e manda il vocale", async () => {
    const id = uuid(1);
    await rows("athlete", `insert into storage.objects (bucket_id, name) values ('chat-audio', '${link}/${id}.mp4')`);
    await rows("athlete", `insert into messages (id, care_link_id, sender_id, body, audio_path, audio_seconds)
      values ('${id}', '${link}', '${ids.athlete}', 'Messaggio vocale · 0:12', '${link}/${id}.mp4', 12)`);
    expect(await rows("coach", `select audio_path, audio_seconds from messages where id = '${id}'`)).toEqual([{ audio_path: `${link}/${id}.mp4`, audio_seconds: 12 }]);
    const [n] = await rows("coach", "select body from notifications where kind = 'message'");
    expect(n.body).toBe("Messaggio vocale · 0:12");
  });

  it("il file lo ascoltano le due parti e il master, non gli altri", async () => {
    expect(await rows("coach", "select name from storage.objects where bucket_id = 'chat-audio'")).toHaveLength(1);
    expect(await rows("master", "select name from storage.objects where bucket_id = 'chat-audio'")).toHaveLength(1);
    expect(await rows("coach2", "select name from storage.objects where bucket_id = 'chat-audio'")).toHaveLength(0);
    expect(await rows("other", "select name from storage.objects where bucket_id = 'chat-audio'")).toHaveLength(0);
  });

  it("niente caricamenti in conversazioni altrui, chiuse o con percorsi strani", async () => {
    await expect(rows("other", `insert into storage.objects (bucket_id, name) values ('chat-audio', '${link}/${uuid(2)}.mp4')`)).rejects.toThrow();
    await expect(rows("athlete", `insert into storage.objects (bucket_id, name) values ('chat-audio', '${closed}/${uuid(3)}.mp4')`)).rejects.toThrow();
    await expect(rows("athlete", `insert into storage.objects (bucket_id, name) values ('chat-audio', 'nota/${uuid(4)}.mp4')`)).rejects.toThrow();
    await expect(rows("coach2", `insert into storage.objects (bucket_id, name) values ('chat-audio', '${link}/${uuid(5)}.mp4')`)).rejects.toThrow();
    // Nella propria conversazione sì.
    await rows("coach2", `insert into storage.objects (bucket_id, name) values ('chat-audio', '${link2}/${uuid(6)}.mp4')`);
  });

  it("il messaggio deve puntare al proprio file, nella propria conversazione", async () => {
    const id = uuid(7);
    // File di un'altra conversazione.
    await expect(rows("athlete", `insert into messages (id, care_link_id, sender_id, body, audio_path, audio_seconds)
      values ('${id}', '${link}', '${ids.athlete}', 'Messaggio vocale', '${link2}/${id}.mp4', 3)`)).rejects.toThrow();
    // Nome diverso dal messaggio.
    await expect(rows("athlete", `insert into messages (id, care_link_id, sender_id, body, audio_path, audio_seconds)
      values ('${id}', '${link}', '${ids.athlete}', 'Messaggio vocale', '${link}/${uuid(1)}.mp4', 3)`)).rejects.toThrow();
    // Senza durata, come post o programmato.
    await expect(rows("athlete", `insert into messages (id, care_link_id, sender_id, body, audio_path)
      values ('${id}', '${link}', '${ids.athlete}', 'Messaggio vocale', '${link}/${id}.mp4')`)).rejects.toThrow();
    await expect(rows("athlete", `insert into messages (id, care_link_id, sender_id, body, audio_path, audio_seconds, kind)
      values ('${id}', '${link}', '${ids.athlete}', 'Messaggio vocale', '${link}/${id}.mp4', 3, 'post')`)).rejects.toThrow();
    await expect(rows("athlete", `insert into messages (id, care_link_id, sender_id, body, audio_path, audio_seconds, created_at)
      values ('${id}', '${link}', '${ids.athlete}', 'Messaggio vocale', '${link}/${id}.mp4', 3, now() + interval '1 day')`)).rejects.toThrow();
    // Oltre i 5 minuti.
    await expect(rows("athlete", `insert into messages (id, care_link_id, sender_id, body, audio_path, audio_seconds)
      values ('${id}', '${link}', '${ids.athlete}', 'Messaggio vocale', '${link}/${id}.mp4', 301)`)).rejects.toThrow();
  });

  it("cancella il file solo chi l'ha caricato", async () => {
    await rows("coach", "delete from storage.objects where bucket_id = 'chat-audio'");
    expect(await rows("athlete", "select name from storage.objects where bucket_id = 'chat-audio'")).toHaveLength(1);
    await rows("athlete", "delete from storage.objects where bucket_id = 'chat-audio'");
    expect(await rows("athlete", "select name from storage.objects where bucket_id = 'chat-audio'")).toHaveLength(0);
  });
});

describe("reazioni ai messaggi", () => {
  let msg;
  beforeAll(async () => {
    msg = uuid(20);
    await rows("coach", `insert into messages (id, care_link_id, sender_id, body) values ('${msg}', '${link}', '${ids.coach}', 'Bella seduta oggi')`);
  });

  it("l'atleta reagisce, cambia reazione e la toglie; il coach la vede", async () => {
    await rows("athlete", `insert into message_reactions (message_id, care_link_id, emoji) values ('${msg}', '${link}', '💪')`);
    await rows("athlete", `update message_reactions set emoji = '🔥' where message_id = '${msg}'`);
    expect(await rows("coach", `select emoji from message_reactions where message_id = '${msg}'`)).toEqual([{ emoji: "🔥" }]);
    expect(await rows("master", `select emoji from message_reactions`)).toHaveLength(1);
    expect(await rows("coach2", `select emoji from message_reactions`)).toHaveLength(0);
  });

  it("una sola reazione a testa, solo tra quelle previste, solo nella propria conversazione", async () => {
    await expect(rows("athlete", `insert into message_reactions (message_id, care_link_id, emoji) values ('${msg}', '${link}', '👍')`)).rejects.toThrow();
    await expect(rows("coach", `insert into message_reactions (message_id, care_link_id, emoji) values ('${msg}', '${link}', '🤡')`)).rejects.toThrow();
    await expect(rows("coach2", `insert into message_reactions (message_id, care_link_id, emoji) values ('${msg}', '${link}', '👍')`)).rejects.toThrow();
    // Messaggio di un'altra conversazione dichiarato nella propria.
    await expect(rows("coach2", `insert into message_reactions (message_id, care_link_id, emoji) values ('${msg}', '${link2}', '👍')`)).rejects.toThrow();
    await expect(rows("coach", `insert into message_reactions (message_id, care_link_id, profile_id, emoji) values ('${msg}', '${link}', '${ids.athlete}', '👍')`)).rejects.toThrow();
  });

  it("nessuno tocca la reazione di un altro", async () => {
    await rows("coach", `update message_reactions set emoji = '👍'`);
    await rows("coach", `delete from message_reactions`);
    expect(await rows("athlete", `select emoji from message_reactions`)).toEqual([{ emoji: "🔥" }]);
    await rows("athlete", `delete from message_reactions`);
    expect(await rows("athlete", `select emoji from message_reactions`)).toEqual([]);
  });

  it("niente reazioni a un messaggio programmato", async () => {
    const future = uuid(21);
    await rows("coach", `insert into messages (id, care_link_id, sender_id, body, created_at) values ('${future}', '${link}', '${ids.coach}', 'Domani', now() + interval '1 day')`);
    await expect(rows("coach", `insert into message_reactions (message_id, care_link_id, emoji) values ('${future}', '${link}', '👍')`)).rejects.toThrow();
  });
});
