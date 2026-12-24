// Nave 23/12: foto, modifica ed eliminazione in chat; bacheca con risposte, reazioni, modifica e post programmati.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const id = n => `00000000-0000-0000-0000-0000000000${n}`;
const ids = { coach: id("c1"), altro: id("c2"), anna: id("a1"), bruno: id("a2"), carla: id("a3"), fuori: id("a4"), master: id("ff") };
let db, link, linkFuori, studio;
const as = async (key, sql, params) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
};
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const say = async (key, body, extra = "") => (await as(key, `insert into messages (care_link_id, sender_id, body${extra ? ", created_at" : ""}) values ('${link}', '${ids[key]}', $1${extra ? `, ${extra}` : ""}) returning id`, [body]))[0].id;
const notes = key => as(key, "select title, body, link from notifications where kind in ('message', 'community') order by created_at, title");

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [k, uid] of Object.entries(ids)) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [uid, `${k}@test.local`, JSON.stringify({ full_name: k })]);
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.altro}'); update profiles set is_master = true where id = '${ids.master}';`);
  studio = (await one(`insert into studios (name, created_by) values ('Studio', '${ids.coach}') returning id`)).id;
  const st2 = (await one(`insert into studios (name, created_by) values ('Altro', '${ids.altro}') returning id`)).id;
  await db.exec(`insert into studio_members (studio_id, profile_id, role) values ('${studio}', '${ids.coach}', 'owner'), ('${st2}', '${ids.altro}', 'owner')`);
  const mk = async (a, c, level) => (await one("insert into care_links (athlete_id, professional_id, community) values ($1, $2, $3) returning id", [ids[a], ids[c], level])).id;
  link = await mk("anna", "coach", "on");
  await mk("bruno", "coach", "on");
  await mk("carla", "coach", "post");
  linkFuori = await mk("fuori", "altro", "on");
}, 120_000);

describe("foto in chat", () => {
  it("il percorso deve essere quello del messaggio, al massimo sei foto", async () => {
    const m = id("11");
    const send = paths => as("anna", "insert into messages (id, care_link_id, sender_id, body, photo_paths) values ($1, $2, $3, '📷 Foto', $4) returning photo_paths", [m, link, ids.anna, paths]);
    await expect(send([`${linkFuori}/${m}/0.jpg`])).rejects.toThrow(/photo_paths/);
    await expect(send([`${link}/${id("12")}/0.jpg`])).rejects.toThrow(/photo_paths/);
    await expect(send([`${link}/${m}/../x.jpg`])).rejects.toThrow(/photo_paths/);
    await expect(send(Array.from({ length: 7 }, (_, i) => `${link}/${m}/${i}.jpg`))).rejects.toThrow(/6 foto/);
    expect((await send([`${link}/${m}/0.jpg`]))[0].photo_paths).toHaveLength(1);
  });
  it("il file lo vedono e lo caricano solo le due parti; il master guarda soltanto", async () => {
    const name = `${link}/${id("11")}/0.jpg`;
    const up = key => as(key, "insert into storage.objects (bucket_id, name) values ('chat-photos', $1)", [name]);
    await up("anna");
    await expect(up("bruno")).rejects.toThrow(/row-level security/);
    await expect(up("master")).rejects.toThrow(/row-level security/);
    const see = async key => (await as(key, "select name from storage.objects where bucket_id = 'chat-photos'")).length;
    expect([await see("anna"), await see("coach"), await see("master"), await see("bruno"), await see("altro")]).toEqual([1, 1, 1, 0, 0]);
    await as("coach", "delete from storage.objects where bucket_id = 'chat-photos'");
    expect(await see("anna")).toBe(1);
  });
});

describe("modifica ed elimina in chat", () => {
  it("si modifica solo il proprio, entro 15 minuti, e l'avviso non letto segue", async () => {
    const m = await say("anna", "Domai alle 18");
    await expect(as("coach", "select edit_message($1, 'x')", [m])).rejects.toThrow(/non trovato/);
    await expect(as("altro", "select edit_message($1, 'x')", [m])).rejects.toThrow(/non trovato/);
    await expect(as("anna", "select edit_message($1, '  ')", [m])).rejects.toThrow(/vuoto/);
    await as("anna", "select edit_message($1, 'Domani alle 18')", [m]);
    const row = await one("select body, edited_at from messages where id = $1", [m]);
    expect(row.body).toBe("Domani alle 18");
    expect(row.edited_at).not.toBeNull();
    expect((await notes("coach")).at(-1).body).toBe("Domani alle 18");
    await db.query("update messages set created_at = now() - interval '20 minutes' where id = $1", [m]);
    await expect(as("anna", "select edit_message($1, 'tardi')", [m])).rejects.toThrow(/15 minuti/);
  });
  it("un aggiornamento diretto del testo resta vietato, e nessuno si segna da solo come modificato", async () => {
    const m = await say("anna", "ciao");
    await expect(as("anna", "update messages set body = 'altro' where id = $1", [m])).rejects.toThrow(/permission denied/);
    const r = await as("anna", "insert into messages (care_link_id, sender_id, body, deleted_at, edited_at) values ($1, $2, 'x', now(), now()) returning deleted_at, edited_at", [link, ids.anna]);
    expect(r[0]).toEqual({ deleted_at: null, edited_at: null });
  });
  it("eliminando sparisce il contenuto per tutti, entro 24 ore; il messaggio resta come segno", async () => {
    const m = await say("coach", "Testo sbagliato");
    await as("anna", "insert into message_reactions (message_id, care_link_id, emoji) values ($1, $2, '🔥')", [m, link]);
    await expect(as("anna", "select delete_message($1)", [m])).rejects.toThrow(/non trovato/);
    await as("coach", "select delete_message($1)", [m]);
    expect(await as("anna", "select body, deleted_at is not null as via from messages where id = $1", [m])).toEqual([{ body: "Messaggio eliminato", via: true }]);
    expect(await as("anna", "select * from message_reactions where message_id = $1", [m])).toEqual([]);
    expect((await notes("anna")).some(n => n.link.endsWith(m))).toBe(false);
    await expect(as("coach", "select edit_message($1, 'torna')", [m])).rejects.toThrow(/non trovato/);
    const old = await say("coach", "vecchio");
    await db.query("update messages set created_at = now() - interval '25 hours' where id = $1", [old]);
    await expect(as("coach", "select delete_message($1)", [old])).rejects.toThrow(/24 ore/);
  });
  it("un programmato si corregge senza segno e si elimina del tutto", async () => {
    const m = await say("coach", "per dopo", "now() + interval '2 hours'");
    await as("coach", "select edit_message($1, 'per dopo, corretto')", [m]);
    expect(await one("select body, edited_at from messages where id = $1", [m])).toEqual({ body: "per dopo, corretto", edited_at: null });
    await as("coach", "select delete_message($1)", [m]);
    expect(await one("select count(*)::int as n from messages where id = $1", [m])).toEqual({ n: 0 });
  });
});

describe("bacheca dello studio", () => {
  const post = async (key, body, extra = {}) => {
    const cols = { studio_id: studio, author_id: ids[key], body, ...extra };
    const k = Object.keys(cols);
    return (await as(key, `insert into community_posts (${k.join(", ")}) values (${k.map((_, i) => `$${i + 1}`).join(", ")}) returning id`, Object.values(cols)))[0].id;
  };
  const inTwoHours = () => new Date(Date.now() + 7200_000).toISOString();

  it("più foto, solo dalla propria cartella; la prima resta in photo_path", async () => {
    const p = n => `${studio}/${ids.carla}/${n}.jpg`;
    const idp = await post("carla", "", { photo_path: p(1), photo_paths: [p(1), p(2)] });
    expect(await one("select photo_path, cardinality(photo_paths) as n from community_posts where id = $1", [idp])).toEqual({ photo_path: p(1), n: 2 });
    await expect(post("carla", "x", { photo_paths: [`${studio}/${ids.coach}/1.jpg`] })).rejects.toThrow(/Foto non valida/);
  });
  it("un post programmato è nascosto agli iscritti, con il suo avviso, finché non esce", async () => {
    const p = await post("coach", "Orari di gennaio", { created_at: inTwoHours() });
    const see = async key => (await as(key, "select id from community_posts where id = $1", [p])).length;
    expect([await see("coach"), await see("master"), await see("anna"), await see("carla"), await see("fuori")]).toEqual([1, 1, 0, 0, 0]);
    await expect(as("anna", "insert into community_comments (post_id, author_id, body) values ($1, $2, 'prima')", [p, ids.anna])).rejects.toThrow(/row-level security/);
    expect((await notes("anna")).some(n => n.link.endsWith(p))).toBe(false);
    await expect(as("anna", "select community_publish_now($1)", [p])).rejects.toThrow(/non trovato/);
    await as("coach", "select community_publish_now($1)", [p]);
    expect(await see("anna")).toBe(1);
    expect((await notes("anna")).some(n => n.link.endsWith(p))).toBe(true);
    await as("coach", "delete from community_posts where id = $1", [p]);
    expect((await notes("anna")).some(n => n.link.endsWith(p))).toBe(false);
  });
  it("il post e il commento li corregge solo chi li ha scritti; un sondaggio votato non cambia", async () => {
    const p = await post("carla", "Primo staco");
    await expect(as("coach", "select community_edit_post($1, 'x')", [p])).rejects.toThrow(/non trovato/);
    await expect(as("coach", "update community_posts set body = 'x' where id = $1", [p])).rejects.toThrow(/permission denied/);
    await as("carla", "select community_edit_post($1, 'Primo stacco')", [p]);
    expect((await as("anna", "select body, edited_at is not null as e from community_posts where id = $1", [p]))[0]).toEqual({ body: "Primo stacco", e: true });
    const [{ id: c }] = await as("anna", "insert into community_comments (post_id, author_id, body) values ($1, $2, 'brva') returning id", [p, ids.anna]);
    await expect(as("carla", "select community_edit_comment($1, 'x')", [c])).rejects.toThrow(/non trovato/);
    await as("anna", "select community_edit_comment($1, 'brava')", [c]);
    expect((await one("select body from community_comments where id = $1", [c])).body).toBe("brava");
    const s = await post("coach", "Che ora?", { kind: "poll", poll_options: ["9", "10"] });
    await as("anna", "insert into community_poll_votes (post_id, profile_id, option) values ($1, $2, 0)", [s, ids.anna]);
    await expect(as("coach", "select community_edit_post($1, 'Che giorno?')", [s])).rejects.toThrow(/già dei voti/);
  });
  it("una risposta avvisa chi aveva commentato e l'autore del post, una volta sola", async () => {
    const p = await post("carla", "Risultato");
    const [{ id: c }] = await as("anna", "insert into community_comments (post_id, author_id, body) values ($1, $2, 'brava') returning id", [p, ids.anna]);
    await as("bruno", "insert into community_comments (post_id, author_id, body, reply_to) values ($1, $2, 'concordo', $3)", [p, ids.bruno, c]);
    const on = async key => (await notes(key)).filter(n => n.link.endsWith(p)).map(n => n.title);
    expect(await on("anna")).toEqual(expect.arrayContaining(["bruno ha risposto al tuo commento"]));
    expect(await on("carla")).toEqual(["bruno ha commentato il tuo post"]);
    await as("bruno", "insert into community_comments (post_id, author_id, body, reply_to) values ($1, $2, 'di nuovo', $3)", [p, ids.bruno, c]);
    expect((await on("anna")).filter(t => t.includes("risposto"))).toHaveLength(1);
    const altro = await post("coach", "Altro post");
    await expect(as("bruno", "insert into community_comments (post_id, author_id, body, reply_to) values ($1, $2, 'x', $3)", [altro, ids.bruno, c])).rejects.toThrow(/Commento non trovato/);
  });
  it("reazione a scelta che si può cambiare, e «mi piace» sui commenti solo per chi è dentro", async () => {
    const p = await post("coach", "Forza!");
    await as("anna", "insert into community_cheers (post_id, profile_id) values ($1, $2)", [p, ids.anna]);
    await as("anna", "update community_cheers set emoji = '🔥' where post_id = $1", [p]);
    expect(await as("coach", "select emoji from community_cheers where post_id = $1", [p])).toEqual([{ emoji: "🔥" }]);
    await expect(as("anna", "update community_cheers set emoji = '💩' where post_id = $1", [p])).rejects.toThrow(/check/);
    await as("bruno", "update community_cheers set emoji = '🙏' where post_id = $1", [p]);
    expect(await as("coach", "select emoji from community_cheers where post_id = $1", [p])).toEqual([{ emoji: "🔥" }]);
    const [{ id: c }] = await as("anna", "insert into community_comments (post_id, author_id, body) values ($1, $2, 'ok') returning id", [p, ids.anna]);
    const like = key => as(key, "insert into community_comment_likes (comment_id, profile_id) values ($1, $2)", [c, ids[key]]);
    await like("bruno");
    await expect(like("fuori")).rejects.toThrow(/row-level security/);
    await expect(as("bruno", "insert into community_comment_likes (comment_id, profile_id) values ($1, $2)", [c, ids.carla])).rejects.toThrow(/row-level security/);
    const see = async key => (await as(key, "select * from community_comment_likes where comment_id = $1", [c])).length;
    expect([await see("anna"), await see("master"), await see("fuori")]).toEqual([1, 1, 0]);
    await as("anna", "delete from community_comment_likes where comment_id = $1", [c]);
    expect(await see("anna")).toBe(1);
  });
});
