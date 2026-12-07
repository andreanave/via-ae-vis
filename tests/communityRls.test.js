// Community dello studio: chi vede la bacheca, chi scrive, chi chatta in privato.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const ids = {
  coach: "00000000-0000-0000-0000-00000000000c",
  coach2: "00000000-0000-0000-0000-00000000000d",
  anna: "00000000-0000-0000-0000-0000000000a1",
  bruno: "00000000-0000-0000-0000-0000000000a2",
  carla: "00000000-0000-0000-0000-0000000000a3",
  dario: "00000000-0000-0000-0000-0000000000a4",
  esterno: "00000000-0000-0000-0000-0000000000a5",
  master: "00000000-0000-0000-0000-0000000000ff",
};
const email = key => `${key}@test.local`;
let db, studio, studio2, post;
const as = async (key, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);
    select set_config('request.jwt.claim.email', '${email(key)}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const rows = async (key, sql, params) => as(key, async () => (await db.query(sql, params)).rows);
const link = (athlete, coach, level) => db.query(
  `insert into care_links (athlete_id, professional_id, community) values ($1, $2, $3) returning id`, [ids[athlete], ids[coach], level]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const [key, id] of Object.entries(ids)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email(key), JSON.stringify({ full_name: key })]);
  }
  await db.exec(`update profiles set role = 'professional' where id in ('${ids.coach}', '${ids.coach2}');
    update profiles set is_master = true where id = '${ids.master}';
    update profiles set nickname = 'Annina' where id = '${ids.anna}';`);
  [{ id: studio }] = (await db.query(`insert into studios (name, created_by) values ('Vis æ Vis', '${ids.coach}') returning id`)).rows;
  [{ id: studio2 }] = (await db.query(`insert into studios (name, created_by) values ('Altra palestra', '${ids.coach2}') returning id`)).rows;
  await db.exec(`insert into studio_members (studio_id, profile_id, role) values ('${studio}', '${ids.coach}', 'owner'), ('${studio2}', '${ids.coach2}', 'owner');`);
  await link("anna", "coach", "chat");
  await link("bruno", "coach", "chat");
  await link("carla", "coach", "feed");
  await link("dario", "coach", "off");
  await link("esterno", "coach2", "chat");
});

describe("chi è nella community", () => {
  it("ogni persona vede solo le proprie community, con il proprio livello", async () => {
    expect(await rows("anna", "select name, level from my_communities()")).toEqual([{ name: "Vis æ Vis", level: "chat" }]);
    expect(await rows("carla", "select level from my_communities()")).toEqual([{ level: "feed" }]);
    expect(await rows("coach", "select level from my_communities()")).toEqual([{ level: "staff" }]);
    expect(await rows("dario", "select * from my_communities()")).toEqual([]);
    expect(await rows("esterno", "select name from my_communities()")).toEqual([{ name: "Altra palestra" }]);
  });

  it("l'elenco delle persone lo vede solo chi è dentro, e non contiene chi è spento", async () => {
    const m = await rows("anna", `select full_name, nickname, level from community_members('${studio}')`);
    expect(m.map(x => x.full_name)).toEqual(["coach", "anna", "bruno", "carla"]);
    expect(m.find(x => x.full_name === "anna").nickname).toBe("Annina");
    expect(await rows("dario", `select * from community_members('${studio}')`)).toEqual([]);
    expect(await rows("esterno", `select * from community_members('${studio}')`)).toEqual([]);
  });
});

describe("bacheca", () => {
  it("chi è dentro pubblica e legge; chi è spento o di un altro studio non vede nulla", async () => {
    [{ id: post }] = await rows("carla", `insert into community_posts (studio_id, author_id, kind, body) values ('${studio}', '${ids.carla}', 'result', 'Nuovo record di stacco: 120 kg') returning id`);
    await rows("coach", `insert into community_posts (studio_id, author_id, body) values ('${studio}', '${ids.coach}', 'Sabato allenamento di gruppo')`);
    expect(await rows("anna", "select id from community_posts")).toHaveLength(2);
    expect(await rows("dario", "select id from community_posts")).toHaveLength(0);
    expect(await rows("esterno", "select id from community_posts")).toHaveLength(0);
    expect(await rows("master", "select id from community_posts")).toHaveLength(2);
  });

  it("nessuno pubblica a nome di altri, in uno studio non suo o con la community spenta", async () => {
    await expect(rows("anna", `insert into community_posts (studio_id, author_id, body) values ('${studio}', '${ids.bruno}', 'x')`)).rejects.toThrow();
    await expect(rows("dario", `insert into community_posts (studio_id, author_id, body) values ('${studio}', '${ids.dario}', 'x')`)).rejects.toThrow();
    await expect(rows("esterno", `insert into community_posts (studio_id, author_id, body) values ('${studio}', '${ids.esterno}', 'x')`)).rejects.toThrow();
    await expect(rows("master", `insert into community_posts (studio_id, author_id, body) values ('${studio}', '${ids.master}', 'x')`)).rejects.toThrow();
  });

  it("la foto deve stare nella propria cartella dello studio", async () => {
    await expect(rows("anna", `insert into community_posts (studio_id, author_id, photo_path) values ('${studio}', '${ids.anna}', '${studio}/${ids.bruno}/x.jpg')`)).rejects.toThrow();
    await rows("anna", `insert into storage.objects (bucket_id, name) values ('community', '${studio}/${ids.anna}/a.jpg')`);
    await expect(rows("anna", `insert into storage.objects (bucket_id, name) values ('community', '${studio2}/${ids.anna}/a.jpg')`)).rejects.toThrow();
    await rows("anna", `insert into community_posts (studio_id, author_id, photo_path) values ('${studio}', '${ids.anna}', '${studio}/${ids.anna}/a.jpg')`);
    expect(await rows("bruno", "select name from storage.objects where bucket_id = 'community'")).toHaveLength(1);
    expect(await rows("dario", "select name from storage.objects where bucket_id = 'community'")).toHaveLength(0);
  });

  it("commenti e 💪: il commento avvisa l'autore del post", async () => {
    await rows("anna", `insert into community_comments (post_id, author_id, body) values ('${post}', '${ids.anna}', 'Grande!')`);
    await rows("anna", `insert into community_cheers (post_id, profile_id) values ('${post}', '${ids.anna}')`);
    await expect(rows("anna", `insert into community_cheers (post_id, profile_id) values ('${post}', '${ids.bruno}')`)).rejects.toThrow();
    await expect(rows("dario", `insert into community_comments (post_id, author_id, body) values ('${post}', '${ids.dario}', 'x')`)).rejects.toThrow();
    const [n] = await rows("carla", "select title, link from notifications where kind = 'community'");
    expect(n.title).toBe("Annina ha commentato il tuo post");
    expect(n.link).toBe(`/community?post=${post}`);
  });

  it("cancella l'autore o lo staff; fissa in alto solo lo staff", async () => {
    await rows("bruno", `delete from community_posts where id = '${post}'`);
    await rows("bruno", `update community_posts set pinned = true where id = '${post}'`);
    expect(await rows("anna", `select pinned from community_posts where id = '${post}'`)).toEqual([{ pinned: false }]);
    await rows("coach", `update community_posts set pinned = true where id = '${post}'`);
    expect(await rows("anna", `select pinned from community_posts where id = '${post}'`)).toEqual([{ pinned: true }]);
    await expect(rows("anna", `update community_posts set body = 'x' where id = '${post}'`)).rejects.toThrow();
    await rows("coach", `delete from community_comments where post_id = '${post}'`);
    expect(await rows("carla", `select id from community_comments where post_id = '${post}'`)).toHaveLength(0);
  });
});

describe("chat tra atleti", () => {
  it("solo tra due atleti con la chat accesa nello stesso studio", async () => {
    await rows("anna", `insert into community_messages (studio_id, sender_id, recipient_id, body) values ('${studio}', '${ids.anna}', '${ids.bruno}', 'Ci vediamo in palestra?')`);
    await expect(rows("anna", `insert into community_messages (studio_id, sender_id, recipient_id, body) values ('${studio}', '${ids.anna}', '${ids.carla}', 'x')`)).rejects.toThrow();
    await expect(rows("carla", `insert into community_messages (studio_id, sender_id, recipient_id, body) values ('${studio}', '${ids.carla}', '${ids.anna}', 'x')`)).rejects.toThrow();
    await expect(rows("anna", `insert into community_messages (studio_id, sender_id, recipient_id, body) values ('${studio}', '${ids.anna}', '${ids.esterno}', 'x')`)).rejects.toThrow();
    expect(await rows("bruno", "select body from community_messages")).toEqual([{ body: "Ci vediamo in palestra?" }]);
    expect(await rows("carla", "select id from community_messages")).toHaveLength(0);
    expect(await rows("coach", "select id from community_messages")).toHaveLength(0);
    const [n] = await rows("bruno", "select title, link from notifications where kind = 'community'");
    expect(n).toEqual({ title: "Annina", link: `/community/chat/${ids.anna}` });
  });

  it("se il coach spegne la chat di un atleta, non si scrive più", async () => {
    await rows("coach", `update care_links set community = 'feed' where athlete_id = '${ids.bruno}'`);
    await expect(rows("anna", `insert into community_messages (studio_id, sender_id, recipient_id, body) values ('${studio}', '${ids.anna}', '${ids.bruno}', 'x')`)).rejects.toThrow();
    await rows("coach", `update care_links set community = 'off' where athlete_id = '${ids.bruno}'`);
    expect(await rows("bruno", "select id from community_posts")).toHaveLength(0);
  });

  it("l'atleta non accende la community da solo", async () => {
    await rows("dario", `update care_links set community = 'chat' where athlete_id = '${ids.dario}'`);
    expect(await rows("coach", `select community from care_links where athlete_id = '${ids.dario}'`)).toEqual([{ community: "off" }]);
  });
});
