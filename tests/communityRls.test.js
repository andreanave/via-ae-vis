// Community dello studio: il canale dello studio. Pubblica lo staff (e gli atleti col permesso), gli iscritti commentano.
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
  await link("anna", "coach", "on");
  await link("bruno", "coach", "on");
  await link("carla", "coach", "post");
  await link("dario", "coach", "off");
  await link("esterno", "coach2", "on");
});

describe("chi è nella community", () => {
  it("ogni persona vede solo le proprie community, con il proprio livello", async () => {
    expect(await rows("anna", "select name, level from my_communities()")).toEqual([{ name: "Vis æ Vis", level: "member" }]);
    expect(await rows("coach", "select level from my_communities()")).toEqual([{ level: "staff" }]);
    expect(await rows("dario", "select * from my_communities()")).toEqual([]);
    expect(await rows("esterno", "select name from my_communities()")).toEqual([{ name: "Altra palestra" }]);
  });

  it("l'elenco delle persone lo vede solo chi è dentro, e non contiene chi non è iscritto", async () => {
    const m = await rows("anna", `select full_name, nickname, level from community_members('${studio}')`);
    expect(m.map(x => x.full_name)).toEqual(["coach", "anna", "bruno", "carla"]);
    expect(m.find(x => x.full_name === "anna").nickname).toBe("Annina");
    expect(await rows("dario", `select * from community_members('${studio}')`)).toEqual([]);
    expect(await rows("esterno", `select * from community_members('${studio}')`)).toEqual([]);
  });

  it("non esiste più la chat privata tra atleti", async () => {
    expect((await db.query("select to_regclass('public.community_messages') as t")).rows[0].t).toBeNull();
  });
});

describe("canale dello studio", () => {
  it("pubblica il coach e lo leggono gli iscritti; chi non è iscritto o è di un altro studio non vede nulla", async () => {
    [{ id: post }] = await rows("coach", `insert into community_posts (studio_id, author_id, kind, body) values ('${studio}', '${ids.coach}', 'result', 'Carla: nuovo record di stacco, 120 kg') returning id`);
    await rows("coach", `insert into community_posts (studio_id, author_id, body) values ('${studio}', '${ids.coach}', 'Sabato allenamento di gruppo')`);
    expect(await rows("anna", "select id from community_posts")).toHaveLength(2);
    expect(await rows("dario", "select id from community_posts")).toHaveLength(0);
    expect(await rows("esterno", "select id from community_posts")).toHaveLength(0);
    expect(await rows("master", "select id from community_posts")).toHaveLength(2);
  });

  it("il nuovo post avvisa tutti gli iscritti, non chi lo pubblica né chi è fuori", async () => {
    expect(await rows("anna", "select link from notifications where kind = 'community'")).toHaveLength(2);
    expect(await rows("bruno", "select link from notifications where kind = 'community'")).toHaveLength(2);
    expect(await rows("coach", "select id from notifications where kind = 'community'")).toHaveLength(0);
    expect(await rows("dario", "select id from notifications")).toHaveLength(0);
    expect(await rows("esterno", "select id from notifications")).toHaveLength(0);
  });

  it("pubblica solo chi ha il permesso: non gli iscritti semplici, gli spenti, altri studi o a nome di altri", async () => {
    await expect(rows("anna", `insert into community_posts (studio_id, author_id, body) values ('${studio}', '${ids.anna}', 'x')`)).rejects.toThrow();
    await expect(rows("anna", `insert into community_posts (studio_id, author_id, body) values ('${studio}', '${ids.coach}', 'x')`)).rejects.toThrow();
    await expect(rows("dario", `insert into community_posts (studio_id, author_id, body) values ('${studio}', '${ids.dario}', 'x')`)).rejects.toThrow();
    await expect(rows("coach2", `insert into community_posts (studio_id, author_id, body) values ('${studio}', '${ids.coach2}', 'x')`)).rejects.toThrow();
    await expect(rows("master", `insert into community_posts (studio_id, author_id, body) values ('${studio}', '${ids.master}', 'x')`)).rejects.toThrow();
  });

  it("le foto le carica lo staff nella propria cartella; le vedono gli iscritti", async () => {
    await expect(rows("anna", `insert into storage.objects (bucket_id, name) values ('community', '${studio}/${ids.anna}/a.jpg')`)).rejects.toThrow();
    await rows("coach", `insert into storage.objects (bucket_id, name) values ('community', '${studio}/${ids.coach}/a.jpg')`);
    await expect(rows("coach", `insert into community_posts (studio_id, author_id, photo_path) values ('${studio}', '${ids.coach}', '${studio}/${ids.anna}/x.jpg')`)).rejects.toThrow();
    await rows("coach", `insert into community_posts (studio_id, author_id, photo_path) values ('${studio}', '${ids.coach}', '${studio}/${ids.coach}/a.jpg')`);
    expect(await rows("bruno", "select name from storage.objects where bucket_id = 'community'")).toHaveLength(1);
    expect(await rows("dario", "select name from storage.objects where bucket_id = 'community'")).toHaveLength(0);
  });

  it("gli iscritti commentano e mettono 💪; il commento avvisa chi ha pubblicato", async () => {
    await rows("anna", `insert into community_comments (post_id, author_id, body) values ('${post}', '${ids.anna}', 'Grande Carla!')`);
    await rows("anna", `insert into community_cheers (post_id, profile_id) values ('${post}', '${ids.anna}')`);
    await expect(rows("anna", `insert into community_cheers (post_id, profile_id) values ('${post}', '${ids.bruno}')`)).rejects.toThrow();
    await expect(rows("dario", `insert into community_comments (post_id, author_id, body) values ('${post}', '${ids.dario}', 'x')`)).rejects.toThrow();
    await expect(rows("anna", `insert into community_comments (post_id, author_id, body) values ('${post}', '${ids.bruno}', 'x')`)).rejects.toThrow();
    const [n] = await rows("coach", "select title, link from notifications where kind = 'community'");
    expect(n.title).toBe("Annina ha commentato il tuo post");
    expect(n.link).toBe(`/community?post=${post}`);
  });

  it("solo lo staff fissa in alto ed elimina i post; i commenti li elimina l'autore o lo staff", async () => {
    await rows("anna", `delete from community_posts where id = '${post}'`);
    await rows("anna", `update community_posts set pinned = true where id = '${post}'`);
    expect(await rows("bruno", `select pinned from community_posts where id = '${post}'`)).toEqual([{ pinned: false }]);
    await rows("coach", `update community_posts set pinned = true where id = '${post}'`);
    expect(await rows("bruno", `select pinned from community_posts where id = '${post}'`)).toEqual([{ pinned: true }]);
    await expect(rows("coach", `update community_posts set body = 'x' where id = '${post}'`)).rejects.toThrow();
    await rows("bruno", `delete from community_comments where post_id = '${post}'`);
    expect(await rows("carla", `select id from community_comments where post_id = '${post}'`)).toHaveLength(1);
    await rows("coach", `delete from community_comments where post_id = '${post}'`);
    expect(await rows("carla", `select id from community_comments where post_id = '${post}'`)).toHaveLength(0);
  });

  it("l'atleta col permesso pubblica, riceve commenti e cancella solo i suoi post", async () => {
    await rows("carla", `insert into storage.objects (bucket_id, name) values ('community', '${studio}/${ids.carla}/c.jpg')`);
    const [{ id: mine }] = await rows("carla", `insert into community_posts (studio_id, author_id, kind, body, photo_path) values ('${studio}', '${ids.carla}', 'result', 'Il mio primo 120!', '${studio}/${ids.carla}/c.jpg') returning id`);
    await expect(rows("carla", `insert into community_posts (studio_id, author_id, body, pinned) values ('${studio}', '${ids.carla}', 'x', true)`)).rejects.toThrow();
    expect(await rows("anna", `select id from community_posts where id = '${mine}'`)).toHaveLength(1);
    await rows("bruno", `insert into community_comments (post_id, author_id, body) values ('${mine}', '${ids.bruno}', 'Bravissima!')`);
    expect(await rows("carla", `select title from notifications where title like '%commentato%'`)).toHaveLength(1);
    await rows("carla", `delete from community_posts where author_id = '${ids.coach}'`);
    expect(await rows("anna", `select id from community_posts where author_id = '${ids.coach}'`)).toHaveLength(3);
    await rows("carla", `delete from community_posts where id = '${mine}'`);
    expect(await rows("anna", `select id from community_posts where id = '${mine}'`)).toHaveLength(0);
  });

  it("il coach iscrive e toglie; l'atleta non si iscrive da solo", async () => {
    await rows("dario", `update care_links set community = 'on' where athlete_id = '${ids.dario}'`);
    expect(await rows("coach", `select community from care_links where athlete_id = '${ids.dario}'`)).toEqual([{ community: "off" }]);
    await rows("coach", `update care_links set community = 'off' where athlete_id = '${ids.bruno}'`);
    expect(await rows("bruno", "select id from community_posts")).toHaveLength(0);
    await expect(rows("bruno", `insert into community_comments (post_id, author_id, body) values ('${post}', '${ids.bruno}', 'x')`)).rejects.toThrow();
  });
});

describe("sondaggi del coach (Nave 11/12)", () => {
  let poll;
  const fails = async (key, sql, params) => { try { await rows(key, sql, params); return false; } catch { return true; } };
  it("li crea solo lo staff, con da 2 a 6 risposte scritte", async () => {
    [{ id: poll }] = await rows("coach", `insert into community_posts (studio_id, author_id, kind, body, poll_options)
      values ('${studio}', '${ids.coach}', 'poll', 'Sabato chiusi: che orario domenica?', array['9:00', '10:30', '17:00']) returning id`);
    expect(await fails("carla", `insert into community_posts (studio_id, author_id, kind, body, poll_options)
      values ('${studio}', '${ids.carla}', 'poll', 'Mio sondaggio', array['sì', 'no'])`)).toBe(true);
    expect(await fails("coach", `insert into community_posts (studio_id, author_id, kind, body, poll_options)
      values ('${studio}', '${ids.coach}', 'poll', 'Una sola?', array['sì'])`)).toBe(true);
    expect(await fails("coach", `insert into community_posts (studio_id, author_id, kind, body, poll_options)
      values ('${studio}', '${ids.coach}', 'poll', 'Vuota?', array['sì', '  '])`)).toBe(true);
    expect(await fails("coach", `insert into community_posts (studio_id, author_id, kind, body) values ('${studio}', '${ids.coach}', 'poll', 'Senza risposte')`)).toBe(true);
  });

  it("si vota con un tocco; un altro tocco cambia il voto; i totali li vede chi è dentro", async () => {
    await rows("anna", `insert into community_poll_votes (post_id, profile_id, option) values ('${poll}', '${ids.anna}', 0)`);
    await rows("anna", `insert into community_poll_votes (post_id, profile_id, option) values ('${poll}', '${ids.anna}', 1)`);
    await rows("carla", `insert into community_poll_votes (post_id, profile_id, option) values ('${poll}', '${ids.carla}', 1)`);
    expect(await rows("anna", "select option from community_poll_votes")).toEqual([{ option: 1 }]);
    expect(await rows("anna", `select option, votes from community_poll_results(array['${poll}']::uuid[])`)).toEqual([{ option: 1, votes: 2 }]);
    // Chi è stato tolto dalla community non vota.
    expect(await fails("bruno", `insert into community_poll_votes (post_id, profile_id, option) values ('${poll}', '${ids.bruno}', 0)`)).toBe(true);
    // Lo staff vede chi ha votato; l'atleta solo il proprio voto; chi è fuori niente.
    expect(await rows("coach", "select profile_id from community_poll_votes")).toHaveLength(2);
    expect(await rows("esterno", `select * from community_poll_results(array['${poll}']::uuid[])`)).toEqual([]);
    expect(await fails("dario", `insert into community_poll_votes (post_id, profile_id, option) values ('${poll}', '${ids.dario}', 0)`)).toBe(true);
    expect(await fails("anna", `insert into community_poll_votes (post_id, profile_id, option) values ('${poll}', '${ids.bruno}', 0)`)).toBe(true);
    expect(await fails("anna", `insert into community_poll_votes (post_id, profile_id, option) values ('${poll}', '${ids.anna}', 4)`)).toBe(true);
  });

  it("chiuso dal coach non si vota più", async () => {
    await rows("anna", `update community_posts set poll_closes_at = now() where id = '${poll}'`);
    expect((await db.query(`select poll_closes_at from community_posts where id = '${poll}'`)).rows[0].poll_closes_at).toBeNull();
    await rows("coach", `update community_posts set poll_closes_at = now() - interval '1 minute' where id = '${poll}'`);
    expect(await fails("carla", `insert into community_poll_votes (post_id, profile_id, option) values ('${poll}', '${ids.carla}', 2)`)).toBe(true);
  });
});
